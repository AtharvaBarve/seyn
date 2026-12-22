const test = require('node:test');
const assert = require('node:assert/strict');
const { registerIpcHandlers } = require('../src/main/ipc/registerIpcHandlers');
const { createMetadataController } = require('../src/renderer/metadata/metadataController');

function setup(options) {
  const handlers = new Map();
  registerIpcHandlers({ ipcMain: { handle: (name, fn) => handlers.set(name, fn) }, ...options });
  return (name, ...args) => handlers.get(name)({}, ...args);
}

test('track radio uses the recommendations cache with case-sensitive video IDs', async () => {
  const { createMetadataService } = require('../src/main/services/metadataService');
  const calls = [];
  const invoke = setup({
    metadata: createMetadataService(),
    media: { getTrackRadio: async (id) => { calls.push(id); return [{ videoId: id }]; } },
  });
  const controller = createMetadataController({
    api: { getTrackRadio: (...args) => invoke('get-track-radio', ...args) },
  });
  assert.deepEqual((await controller.radio('SeedID')).value, [{ videoId: 'SeedID' }]);
  await controller.radio('SeedID');
  await controller.radio('seedid');
  await assert.rejects(controller.radio('../invalid'), { code: 'invalid' });
  assert.deepEqual(calls, ['SeedID', 'seedid']);
});

test('metadata keeps empty successes and distinguishes sanitized failures through controller', async () => {
  let failure;
  const invoke = setup({ metadata: { request: async () => {
    if (failure) throw Object.assign(new Error('private details'), { code: failure });
    return [];
  } } });
  const controller = createMetadataController({ api: {
    searchYouTube: (...args) => invoke('search-youtube', ...args),
    getLyrics: (...args) => invoke('get-lyrics', ...args),
  } });
  assert.deepEqual((await controller.search('abc')).value, []);
  for (const [raw, code] of [['cancelled','cancelled'], ['ETIMEDOUT','timeout'], ['ENOTFOUND','network'], ['unknown','provider']]) {
    failure = raw;
    assert.deepEqual(await invoke('get-lyrics', 'video-id', undefined, '', true), { ok: false, code });
    await assert.rejects(controller.search('abc'), { code });
    await assert.rejects(controller.lyrics('video-id'), { code });
    assert.deepEqual(await invoke('search-youtube', 'abc'), []);
    assert.deepEqual(await invoke('get-lyrics', 'video-id'), { lyrics: '', lines: [] });
  }
});

test('automatic and manual eviction share saved, playing and preparing protections', async () => {
  let automatic;
  const invoke = setup({
    settings: { read: () => ({ likedSongs: [{ videoId: 'liked-id' }], playlists: [{ songs: [{ videoId: 'list-id' }] }] }) },
    media: {
      audioPathById: id => id + '.mp3', thumbPathById: id => id + '.jpg',
      getActiveCachePaths: () => ['active.part'], downloadAudio: async () => 'new-id.mp3',
    },
    cache: { clear: paths => paths, enforceLimit: paths => { automatic = paths; } },
  });
  await invoke('set-current-video-id', 'playing-id');
  await invoke('download-audio', { videoId: 'new-id' });
  const manual = invoke('clear-cache', ['new-id', '../bad']);
  assert.deepEqual(new Set(automatic), new Set(manual));
  assert.deepEqual(new Set(manual), new Set(['active.part', ...['new-id','playing-id','liked-id','list-id'].flatMap(id => [id+'.mp3', id+'.jpg'])]));
  await invoke('set-current-video-id', '');
  assert.ok(!invoke('clear-cache').includes('playing-id.mp3'));
});

test('cache clearing protects active, liked, and playlist video IDs', () => {
  const handlers = new Map();
  const clearedPaths = [];
  registerIpcHandlers({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    windowProvider: () => null,
    settings: {
      read: () => ({
        likedSongs: [{ videoId: 'liked-id' }],
        playlists: [{ songs: [{ videoId: 'playlist-id' }] }],
      }),
      update: () => ({}),
    },
    cache: {
      clear: (paths) => {
        clearedPaths.push(...paths);
        return { removed: 0 };
      },
    },
    library: { scanMusicFolder: () => [] },
    media: {
      searchYoutube: async () => [],
      getLyricsFromVideo: async () => ({ lyrics: '', lines: [] }),
      downloadAudio: async () => null,
      audioPathById: (id) => `/cache/${id}.mp3`,
      thumbPathById: (id) => `/cache/${id}.jpg`,
    },
  });

  handlers.get('clear-cache')({}, ['active-id', '../unsafe']);

  assert.deepEqual(clearedPaths, [
    '/cache/active-id.mp3',
    '/cache/active-id.jpg',
    '/cache/liked-id.mp3',
    '/cache/liked-id.jpg',
    '/cache/playlist-id.mp3',
    '/cache/playlist-id.jpg',
  ]);
});

test('cache clearing also protects active temporary preparation files', () => {
  const handlers = new Map();
  const clearedPaths = [];
  registerIpcHandlers({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    windowProvider: () => null,
    settings: { read: () => ({ likedSongs: [], playlists: [] }), update: () => ({}) },
    cache: { clear: (paths) => { clearedPaths.push(...paths); return { removed: 0 }; } },
    library: { scanMusicFolder: () => [] },
    media: {
      searchYoutube: async () => [],
      getLyricsFromVideo: async () => ({ lyrics: '', lines: [] }),
      downloadAudio: async () => null,
      getActiveCachePaths: () => ['/cache/song.mp3.request.part'],
      audioPathById: (id) => `/cache/${id}.mp3`,
      thumbPathById: (id) => `/cache/${id}.jpg`,
    },
  });

  handlers.get('clear-cache')({}, []);
  assert.equal(clearedPaths.includes('/cache/song.mp3.request.part'), true);
});

test('expected media cancellation is resolved quietly at the IPC boundary', async () => {
  const handlers = new Map();
  registerIpcHandlers({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    windowProvider: () => null,
    settings: { read: () => ({ likedSongs: [], playlists: [] }), update: () => ({}) },
    cache: { clear: () => ({ removed: 0 }) },
    library: { scanMusicFolder: () => [] },
    media: {
      resolvePlaybackSource: async () => { throw Object.assign(new Error('aborted'), { code: 'cancelled' }); },
      downloadAudio: async () => null,
      audioPathById: (id) => `/cache/${id}.mp3`,
      thumbPathById: (id) => `/cache/${id}.jpg`,
    },
  });
  assert.equal(await handlers.get('resolve-playback-source')({}, { videoId: 'safe-id', requestId: 'cancelled' }), null);
});
