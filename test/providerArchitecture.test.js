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

test('classifies the observed provider failures', () => {
  assert.equal(classifyProviderError(new Error('Unable to parse decipher function'), 'ytdl').code, 'decipher-failure');
  assert.equal(classifyProviderError(new Error('n transform function could not be parsed'), 'ytdl').code, 'decipher-failure');
  assert.equal(classifyProviderError(new Error('Requested format is not available'), 'yt-dlp').code, 'format-unavailable');
});

test('provider health applies exponential cooldown and resets on success', () => {
  let now = 1000;
  const health = createProviderHealthService({ cooldownMs: 100, maxCooldownMs: 500, now: () => now });
  health.recordFailure('ytdl', new Error('failure'));
  assert.equal(health.canAttempt('ytdl'), false);
  now += 100;
  assert.equal(health.canAttempt('ytdl'), true);
  health.recordFailure('ytdl', new Error('failure'));
  assert.equal(health.getStatus('ytdl').unavailableUntil, 1300);
  health.recordSuccess('ytdl');
  assert.equal(health.getStatus('ytdl').failures, 0);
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
