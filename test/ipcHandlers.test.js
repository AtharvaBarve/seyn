const test = require('node:test');
const assert = require('node:assert/strict');
const { registerIpcHandlers } = require('../src/main/ipc/registerIpcHandlers');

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
