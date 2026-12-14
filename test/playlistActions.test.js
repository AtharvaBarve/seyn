const test = require('node:test');
const assert = require('node:assert/strict');
const { createStore } = require('../src/renderer/state/store');
const { createPlaylistActions } = require('../src/renderer/playlists/playlistActions');

function setup() {
  const first = { id: 'first', title: 'First', thumbnail: 'old' };
  const second = { id: 'second', title: 'Second' };
  const state = {
    playlists: [{ id: 'one', name: 'One', songs: [first, second] }, { id: 'two', name: 'Two', songs: [] }],
    selectedPlaylistId: 'one',
    position: 0,
  };
  const store = createStore(state);
  const writes = [];
  const actions = createPlaylistActions({
    getState: store.getState,
    publish: (patch) => store.setState((current) => Object.assign(current, patch)),
    persist: (patch) => writes.push(patch),
    trackKey: (track) => track.id,
  });
  return { actions, first, second, store, writes };
}

test('playlist edits use copy-on-write and share the canonical snapshot', () => {
  const { actions, first, second, store, writes } = setup();
  const { getSnapshot, subscribe } = store.selectSnapshot(({ playlists, selectedPlaylistId }) => ({ playlists, selectedPlaylistId }));
  const before = getSnapshot();
  let notifications = 0;
  const stop = subscribe(() => notifications++);
  assert.equal(actions.add('one', { ...first }), false);
  assert.equal(actions.editTracks('one', 0, -1), false);
  assert.equal(actions.editTracks('one', 0, 1), true);
  assert.deepEqual(getSnapshot().playlists[0].songs, [second, first]);
  assert.deepEqual(before.playlists[0].songs, [first, second]);
  assert.equal(getSnapshot().playlists[1], before.playlists[1]);
  assert.equal(actions.editTracks('one', 0, 1, first), false);
  assert.equal(actions.editTracks('one', 0, 0), true);
  assert.deepEqual(writes[0].playlists[0].songs, [second, first]);
  assert.deepEqual(writes[1].playlists[0].songs, [first]);
  store.setState((state) => Object.assign(state, { position: 16 }));
  assert.equal(notifications, 2);
  stop();
  actions.remove('one');
  assert.equal(notifications, 2);
  assert.equal(getSnapshot().selectedPlaylistId, null);
});

test('late artwork merges into the latest playlist order and never restores removed tracks', () => {
  const { actions, first, second, store, writes } = setup();
  actions.add('two', first);
  actions.editTracks('one', 0, 1);
  actions.editTracks('one', 1, 0);
  actions.add('two', second);
  actions.updateArtwork({ id: 'first', title: 'Older title', thumbnail: 'new' });

  assert.deepEqual(store.getState().playlists[0].songs, [second]);
  assert.deepEqual(store.getState().playlists[1].songs, [{ ...first, thumbnail: 'new' }, second]);
  assert.deepEqual(writes[0].playlists[1].songs, [first]);
  assert.equal(writes.at(-1).playlists, store.getState().playlists);
  const writesBefore = writes.length;
  actions.updateArtwork({ ...first, thumbnail: 'new' });
  actions.updateArtwork({ ...first, thumbnail: '' });
  assert.equal(writes.length, writesBefore);
});

test('creating with a track and deleting preserve the persisted playlist format', () => {
  const { actions, first, store, writes } = setup();
  assert.equal(actions.create('   ', first), false);
  assert.equal(actions.create(' New ', first), true);
  const created = store.getState().playlists.at(-1);
  assert.match(created.id, /^playlist-\d+$/);
  assert.deepEqual(created, { id: created.id, name: 'New', songs: [first] });
  actions.select(created.id);
  assert.equal(writes.length, 1);
  assert.equal(actions.remove(created.id), true);
  assert.equal(store.getState().selectedPlaylistId, null);
  assert.equal(writes.at(-1).playlists.length, 2);
});
