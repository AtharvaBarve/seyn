const test = require('node:test');
const assert = require('node:assert/strict');
const { createPlaybackController } = require('../src/renderer/playback/playbackController');

function controllerFor(audio) {
  return createPlaybackController({
    audio,
    api: {},
    state: { volume: 0.8 },
    queue: {},
    setState: () => {},
    emitMetric: () => {},
    onTrackReady: () => {},
    onError: () => {},
  });
}

function fakeAudio(duration) {
  return {
    duration,
    currentTime: 0,
    paused: true,
    addEventListener: () => {},
    removeEventListener: () => {},
    pause: () => {},
  };
}

test('playback seek clamps to duration when metadata is available', () => {
  const audio = fakeAudio(120);
  controllerFor(audio).seek(500);
  assert.equal(audio.currentTime, 120);
  controllerFor(audio).seek(-5);
  assert.equal(audio.currentTime, 0);
});

test('playback seek remains usable before duration metadata is available', () => {
  const audio = fakeAudio(Number.NaN);
  controllerFor(audio).seek(5);
  assert.equal(audio.currentTime, 5);
});

const { getEventListeners } = require('node:events');
const local = { source: 'local', path: '/音 #3%?.mp3' };
const stream = { type: 'http-stream', providerId: 'ytdl', url: 'https://a.googlevideo.com/song' };
function setup(api = {}) {
  const audio = Object.assign(new EventTarget(), {
    currentTime: 0, paused: true,
    pause() { this.paused = true; },
    async play() { this.paused = false; },
    removeAttribute() { this.src = ''; }, load() {},
  });
  const state = { volume: 0.7, muted: true };
  const ready = [];
  const player = createPlaybackController({
    api, audio, state, queue: { current() {}, setCurrent() {} },
    setState: update => Object.assign(state, update(state)),
    emitMetric() {}, onTrackReady: song => ready.push(song),
  });
  return { player, audio, state, ready };
}

test('100 overlapping starts retain only current listeners and cancel removes them', async () => {
  const { player, audio, ready } = setup();
  await Promise.all(Array.from({ length: 100 }, (_, i) => player.play(local, { position: i + 1 })));
  assert.equal(ready.length, 1);
  assert.equal(getEventListeners(audio, 'error').length, 1);
  assert.equal(getEventListeners(audio, 'loadedmetadata').length, 2);
  audio.dispatchEvent(new Event('loadedmetadata'));
  assert.equal(audio.currentTime, 100);
  player.cancel();
  for (const type of ['error', 'loadedmetadata', 'playing', 'canplay', 'waiting'])
    assert.equal(getEventListeners(audio, type).length, 0);
});

test('local and cached paths encode delimiters and respect mute across selections', async () => {
  const { player, audio } = setup({ resolvePlaybackSource: async () => ({ type: 'cache-file', path: 'C:\\Music\\a#b.mp3' }) });
  await player.play(local);
  assert.equal(audio.src, 'file:///%E9%9F%B3%20%233%25%3F.mp3');
  assert.equal(audio.volume, 0);
  player.volume(0.4);
  await player.play({});
  assert.equal(audio.src, 'file:///C:/Music/a%23b.mp3');
  assert.equal(audio.volume, 0.4);
});

test('late resume cannot mark a cancelled selection playing', async () => {
  const { player, state } = setup();
  await player.play(local);
  await player.toggle();
  const pending = player.toggle();
  player.cancel();
  await pending;
  assert.equal(state.playing, false);
});

test('media error and play rejection share one retry and ignore superseded result', async () => {
  let resolveRetry;
  let calls = 0;
  const { player, audio, state, ready } = setup({
    resolvePlaybackSource: async () => ++calls === 1 ? stream : new Promise(resolve => { resolveRetry = resolve; }),
  });
  const start = audio.play;
  audio.play = async () => {
    audio.dispatchEvent(new Event('error'));
    throw new Error('failed start');
  };
  const pending = player.play({});
  await new Promise(setImmediate);
  assert.equal(state.playbackStatus, 'preparing');
  audio.play = start;
  await player.play(local);
  resolveRetry(stream);
  await pending;
  assert.equal(calls, 2);
  assert.deepEqual(ready, [local]);
  assert.equal(state.currentSong, local);
});

test('mid-track recovery restores position once and stops after a second failure', async () => {
  let calls = 0;
  const { player, audio, ready, state } = setup({
    resolvePlaybackSource: async () => ({ ...stream, url: stream.url + ++calls }),
  });
  await player.play({});
  audio.currentTime = 42;
  audio.dispatchEvent(new Event('error'));
  await new Promise(setImmediate);
  audio.currentTime = 0;
  audio.dispatchEvent(new Event('loadedmetadata'));
  assert.equal(audio.currentTime, 42);
  assert.equal(ready.length, 1);
  audio.dispatchEvent(new Event('error'));
  assert.equal(calls, 2);
  assert.equal(state.playbackStatus, 'error');
  assert.equal(getEventListeners(audio, 'waiting').length, 0);
});

test('rejected resume after a newer pause cannot fail playback', async () => {
  const { player, audio, state } = setup();
  await player.play(local);
  player.toggle();
  audio.play = async () => { audio.paused = false; throw new Error('interrupted'); };
  const pending = player.toggle();
  player.toggle();
  await pending;
  assert.equal(state.playbackStatus, 'paused');
  assert.equal(state.playing, false);
});
