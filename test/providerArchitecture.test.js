const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PassThrough } = require('stream');
const { ProviderError, classifyProviderError } = require('../src/main/providers/providerErrors');
const { createProviderHealthService } = require('../src/main/providers/providerHealthService');
const { createProviderRegistry } = require('../src/main/providers/providerRegistry');
const { createYtdlProvider } = require('../src/main/providers/ytdlProvider');
const { createInFlightRequestStore } = require('../src/main/services/inFlightRequestStore');

test('classifies the observed provider failures', () => {
  assert.equal(classifyProviderError(new Error('Unable to parse decipher function'), 'ytdl').code, 'decipher-failure');
  assert.equal(classifyProviderError(new Error('n transform function could not be parsed'), 'ytdl').code, 'decipher-failure');
  assert.equal(classifyProviderError(new Error('Requested format is not available'), 'yt-dlp').code, 'format-unavailable');
});

test('one request timeout does not cool down unrelated requests', () => {
  let now = 1000;
  const health = createProviderHealthService({ cooldownMs: 100, failureThreshold: 3, now: () => now });
  health.recordFailure('ytdl', new ProviderError('timeout', 'request timed out'), { scope: 'request' });
  assert.equal(health.canAttempt('ytdl'), true);
  assert.equal(health.getStatus('ytdl').consecutiveFailures, 1);
});

test('repeated request failures trigger bounded cooldown and success recovers', () => {
  let now = 1000;
  const health = createProviderHealthService({ cooldownMs: 100, maxCooldownMs: 500, failureThreshold: 3, now: () => now });
  health.recordFailure('ytdl', new ProviderError('timeout', 'failure'), { scope: 'request' });
  health.recordFailure('ytdl', new ProviderError('timeout', 'failure'), { scope: 'request' });
  assert.equal(health.canAttempt('ytdl'), true);
  health.recordFailure('ytdl', new ProviderError('timeout', 'failure'), { scope: 'request' });
  assert.equal(health.canAttempt('ytdl'), false);
  now += 400;
  assert.equal(health.canAttempt('ytdl'), true);
  health.recordSuccess('ytdl');
  assert.equal(health.getStatus('ytdl').failures, 0);
  assert.equal(health.getStatus('ytdl').consecutiveFailures, 0);
});

test('cancellation and track-specific failures do not affect provider health', () => {
  const health = createProviderHealthService({ cooldownMs: 100 });
  health.recordFailure('ytdl', new ProviderError('cancelled', 'cancelled'), { scope: 'request' });
  health.recordFailure('ytdl', new ProviderError('format-unavailable', 'track format unavailable'), { scope: 'track' });
  assert.equal(health.canAttempt('ytdl'), true);
  assert.equal(health.getStatus('ytdl').unavailableUntil, 0);
});

test('registry uses ordered fallback and skips a cooled-down provider', async () => {
  let firstAttempts = 0;
  let secondAttempts = 0;
  const health = createProviderHealthService({ cooldownMs: 60_000 });
  const registry = createProviderRegistry({
    health,
    providers: [
      { id: 'ytdl', isAvailable: async () => true, prepare: async () => { firstAttempts += 1; throw new Error('decipher function failed'); } },
      { id: 'yt-dlp', isAvailable: async () => true, prepare: async () => { secondAttempts += 1; return '/tmp/audio.mp3'; } },
    ],
    logger: { warn: () => {} },
  });

  assert.equal(await registry.prepare({ requestId: 'one' }), '/tmp/audio.mp3');
  assert.equal(firstAttempts, 1);
  assert.equal(secondAttempts, 1);
  assert.equal(await registry.prepare({ requestId: 'two' }), '/tmp/audio.mp3');
  assert.equal(firstAttempts, 1);
  assert.equal(secondAttempts, 2);
});

test('late metadata after cancellation never starts a download', async () => {
  const controller = new AbortController();
  let finish;
  let downloads = 0;
  const provider = createYtdlProvider({
    resolveExecutable: async () => 'fake',
    ffmpeg: { setFfmpegPath() {} },
    ytdl: { Ytdl: class {
      getInfo() { return new Promise(resolve => { finish = resolve; }); }
      download() { downloads++; return new PassThrough(); }
    } },
  });
  const pending = provider.prepare({ signal: controller.signal, filePath: path.join(os.tmpdir(), 'seyn-late') });
  await Promise.resolve();
  controller.abort();
  finish({});
  await assert.rejects(pending, { code: 'cancelled' });
  assert.equal(downloads, 0);
});

test('timeout cancels only the attempt even when abort rejects immediately', async () => {
  const parent = new AbortController();
  let first;
  const registry = createProviderRegistry({
    health: createProviderHealthService(), timeoutMs: 15,
    providers: [
      { id: 'slow', isAvailable: () => true, prepare: ({ signal }) => new Promise((_, reject) => {
        first = signal;
        signal.addEventListener('abort', () => reject(new ProviderError('cancelled', 'stopped')));
      }) },
      { id: 'next', isAvailable: () => true, prepare: ({ signal }) => signal.aborted },
    ],
  });
  assert.equal(await registry.prepare({ signal: parent.signal, abort: () => parent.abort() }), false);
  assert.equal(first.aborted, true);
  assert.equal(parent.signal.aborted, false);
});

test('expired deadline skips availability and cancellation stops pending checks', async () => {
  let checks = 0;
  const registry = createProviderRegistry({
    health: createProviderHealthService(), timeoutMs: 20,
    providers: [{ id: 'slow', isAvailable: () => {
      checks++;
      return new Promise(() => {});
    } }],
  });
  await assert.rejects(registry.prepare({ deadlineAt: Date.now() - 1 }), { code: 'all-providers-failed' });
  assert.equal(checks, 0);
  const parent = new AbortController();
  const pending = registry.prepare({ signal: parent.signal });
  parent.abort();
  await assert.rejects(pending, { code: 'cancelled' });
  await assert.rejects(registry.prepare({}), { code: 'all-providers-failed' });
});

test('cancelled download can be reacquired immediately and stale cleanup preserves its replacement', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seyn-provider-'));
  const electron = require.resolve('electron');
  const original = require.cache[electron];
  const service = require.resolve('../src/main/services/youtubeService');
  const requests = [];
  t.after(() => {
    if (original) require.cache[electron] = original;
    else delete require.cache[electron];
    delete require.cache[service];
    fs.rmdirSync(api.CACHE_DIR);
    fs.rmdirSync(dir);
  });
  require.cache[electron] = { loaded: true, exports: { app: { getPath: () => dir } } };
  t.mock.method(require('../src/main/providers/providerRegistry'), 'createProviderRegistry', () => ({
    prepare: request => new Promise(resolve => requests.push({ request, resolve })),
  }));
  const api = require(service);
  const video = { videoId: 'abcdefghijk', requestId: 'same', deadlineAt: Date.now() - 10 };
  const first = api.downloadAudio(video);
  assert.equal(api.cancelDownload('same'), true);
  const second = api.downloadAudio({ ...video, deadlineAt: undefined });
  requests[0].resolve('old');
  await first;
  assert.equal(requests.length, 2);
  assert.equal(requests[0].request.deadlineAt, video.deadlineAt);
  assert.equal(api.cancelDownload('same'), true);
  assert.equal(requests[1].request.signal.aborted, true);
  requests[1].resolve('new');
  await second;
  assert.deepEqual(api.getActiveCachePaths(), []);
});

test('registry times out a provider and invokes request cancellation', async () => {
  let aborted = false;
  const registry = createProviderRegistry({
    timeoutMs: 10,
    health: createProviderHealthService({ cooldownMs: 60_000 }),
    providers: [{
      id: 'slow',
      isAvailable: async () => true,
      prepare: () => new Promise(() => {}),
    }],
  });
  await assert.rejects(
    registry.prepare({ requestId: 'timeout', abort: () => { aborted = true; } }),
    (error) => error instanceof ProviderError && error.code === 'all-providers-failed',
  );
  assert.equal(aborted, true);
});

test('registry uses the remaining overall deadline for provider attempts', async () => {
  let aborted = false;
  const registry = createProviderRegistry({
    timeoutMs: 5000,
    health: createProviderHealthService({ cooldownMs: 60_000 }),
    providers: [{
      id: 'slow',
      timeoutMs: 5000,
      isAvailable: async () => true,
      prepare: () => new Promise(() => {}),
    }],
  });
  await assert.rejects(
    registry.prepare({ deadlineAt: Date.now() + 15, abort: () => { aborted = true; } }),
    (error) => error.code === 'all-providers-failed',
  );
  assert.equal(aborted, true);
});

test('ytdl provider supports the current class-based API', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'seyn-provider-'));
  const outputPath = path.join(directory, 'audio.mp3');
  const fakeYtdl = {
    Quality: { HighestAudio: 'highestaudio' },
    Ytdl: class {
      async getInfo(url) {
        assert.match(url, /youtube\.com/);
        return { videoDetails: { id: 'video' } };
      }

      download(info, options) {
        assert.equal(info.videoDetails.id, 'video');
        assert.equal(options.filter.hasAudio, true);
        return new PassThrough();
      }
    },
  };
  const fakeFfmpeg = () => ({
    audioBitrate() { return this; },
    format() { return this; },
    on(event, handler) {
      if (event === 'end') this.endHandler = handler;
      return this;
    },
    save(filePath) {
      fs.writeFileSync(filePath, 'test audio');
      setImmediate(() => this.endHandler());
      return this;
    },
  });
  fakeFfmpeg.setFfmpegPath = () => {};
  const provider = createYtdlProvider({
    resolveExecutable: async () => '/usr/bin/ffmpeg',
    ytdl: fakeYtdl,
    ffmpeg: fakeFfmpeg,
  });

  const result = await provider.prepare({
    requestId: 'provider-test',
    videoUrl: 'https://www.youtube.com/watch?v=video',
    filePath: outputPath,
    signal: new AbortController().signal,
  });
  assert.equal(result, outputPath);
  assert.equal(fs.readFileSync(outputPath, 'utf8'), 'test audio');
  fs.rmSync(directory, { recursive: true, force: true });
});

test('ytdl provider resolves a native-compatible direct source without FFmpeg', async () => {
  const fakeYtdl = {
    Ytdl: class {
      async getInfo(url) {
        assert.match(url, /youtube\.com/);
        return {
          formats: [
            { hasAudio: true, hasVideo: false, audioBitrate: 128, mimeType: 'audio/webm; codecs="opus"', url: 'https://media.test/audio.webm' },
            { hasAudio: true, hasVideo: true, audioBitrate: 256, mimeType: 'video/webm', url: 'https://media.test/video.webm' },
          ],
        };
      }
    },
  };
  const provider = createYtdlProvider({
    resolveExecutable: async () => { throw new Error('FFmpeg must not be resolved for direct playback'); },
    ytdl: fakeYtdl,
  });

  const result = await provider.resolveSource({
    requestId: 'direct-source-test',
    videoUrl: 'https://www.youtube.com/watch?v=video',
    signal: new AbortController().signal,
  });
  assert.deepEqual(result, {
    type: 'http-stream',
    url: 'https://media.test/audio.webm',
    mimeType: 'audio/webm; codecs="opus"',
    providerId: 'ytdl',
  });
});

test('ytdl provider supports the compatible function-based API', async () => {
  const fakeYtdl = function fakeYtdl() {};
  fakeYtdl.getInfo = async (url) => {
    assert.match(url, /youtube\.com/);
    return { formats: [{ hasAudio: true, hasVideo: false, audioBitrate: 192, mimeType: 'audio/mp4', url: 'https://media.test/audio.mp4' }] };
  };
  fakeYtdl.chooseFormat = (formats, options) => {
    assert.equal(options.quality, 'highestaudio');
    assert.equal(options.filter, 'audioonly');
    return formats[0];
  };
  const provider = createYtdlProvider({ ytdl: fakeYtdl, resolveExecutable: async () => '' });
  assert.deepEqual(await provider.resolveSource({
    requestId: 'legacy-source',
    videoUrl: 'https://www.youtube.com/watch?v=video',
    signal: new AbortController().signal,
  }), {
    type: 'http-stream',
    url: 'https://media.test/audio.mp4',
    mimeType: 'audio/mp4',
    providerId: 'ytdl',
  });
});

test('aborted shared source entries are replaced without stale cleanup', async () => {
  const store = createInFlightRequestStore();
  let aborts = 0;
  let resolveFirst;
  const first = store.acquire('song', 'first', ({ setAbort }) => {
    setAbort(() => { aborts += 1; });
    return new Promise((resolve) => { resolveFirst = resolve; });
  });
  assert.equal(store.cancel('first'), true);
  let resolveSecond;
  const second = store.acquire('song', 'second', ({ setAbort }) => {
    setAbort(() => { aborts += 1; });
    return new Promise((resolve) => { resolveSecond = resolve; });
  });
  assert.equal(aborts, 1);
  resolveFirst('stale');
  resolveSecond('fresh');
  assert.equal(await first, 'stale');
  assert.equal(await second, 'fresh');
  assert.equal(store.status('song'), null);
});

test('cancelling one shared consumer preserves the active request', async () => {
  const store = createInFlightRequestStore();
  let aborts = 0;
  let resolve;
  const first = store.acquire('song', 'first', ({ setAbort }) => {
    setAbort(() => { aborts += 1; });
    return new Promise((done) => { resolve = done; });
  });
  const second = store.acquire('song', 'second', () => first);
  assert.equal(store.cancel('first'), true);
  assert.equal(aborts, 0);
  resolve('shared');
  assert.equal(await first, 'shared');
  assert.equal(await second, 'shared');
});

test('registry reports cooled-down providers instead of empty causes', async () => {
  const health = createProviderHealthService({ cooldownMs: 60_000 });
  const registry = createProviderRegistry({
    health,
    providers: [{ id: 'offline', isAvailable: async () => { throw new Error('network unavailable'); }, prepare: async () => null }],
  });
  await assert.rejects(registry.prepare({ requestId: 'first' }));
  await assert.rejects(registry.prepare({ requestId: 'second' }), (error) => {
    assert.equal(error.code, 'all-providers-failed');
    assert.match(error.message, /offline:provider-cooldown/);
    assert.equal(error.cause.length, 1);
    return true;
  });
});

test('intentional provider cancellation does not cool down the provider', async () => {
  const health = createProviderHealthService({ cooldownMs: 60_000 });
  const registry = createProviderRegistry({
    health,
    providers: [{
      id: 'cancellable',
      isAvailable: async () => true,
      prepare: async () => { throw new ProviderError('cancelled', 'request cancelled', { providerId: 'cancellable' }); },
    }],
  });
  await assert.rejects(registry.prepare({ requestId: 'cancelled' }), (error) => error.code === 'cancelled');
  assert.equal(health.canAttempt('cancellable'), true);
  assert.equal(health.getStatus('cancellable').unavailableUntil, 0);
});

test('unsupported formats do not cool down a provider', async () => {
  const health = createProviderHealthService({ cooldownMs: 60_000 });
  const registry = createProviderRegistry({
    health,
    providers: [{
      id: 'format-limited',
      isAvailable: async () => true,
      prepare: async () => { throw new ProviderError('format-unavailable', 'unsupported format', { providerId: 'format-limited', retryable: false }); },
    }],
  });
  await assert.rejects(registry.prepare({ requestId: 'format' }));
  assert.equal(health.canAttempt('format-limited'), true);
  assert.equal(health.getStatus('format-limited').unavailableUntil, 0);
});
