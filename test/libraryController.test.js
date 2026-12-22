const test = require('node:test');
const assert = require('node:assert/strict');
const { create } = require('../src/renderer/library/libraryController');

test('selecting a new folder supersedes a pending startup library request', async () => {
  const state = {};
  let finishStartup;
  const songs = [{ id: 'new' }];
  const library = create({
    publishState: patch => Object.assign(state, patch),
    api: {
      getLocalSongs: () => new Promise(resolve => { finishStartup = resolve; }),
      browseMusicFolder: async () => songs,
      getSettings: async () => ({ musicFolder: '/new' }),
    },
  });
  const startup = library.load();
  assert.equal(state.libraryStatus, 'loading');
  await library.browseFolder();
  finishStartup([{ id: 'old' }]);
  await startup;
  assert.deepEqual(state, { libraryStatus: 'ready', songs, musicFolder: '/new' });
});

test('a failed startup request can be retried', async () => {
  const state = {};
  let calls = 0;
  const library = create({
    publishState: patch => Object.assign(state, patch),
    api: { getLocalSongs: async () => {
      if (++calls === 1) throw new Error('Simulated failure');
      return [];
    } },
  });
  await library.load();
  assert.equal(state.libraryStatus, 'error');
  await library.load();
  assert.deepEqual(state, { libraryStatus: 'ready', songs: [] });
});
