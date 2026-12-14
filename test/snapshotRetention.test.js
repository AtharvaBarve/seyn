const test = require('node:test');
const assert = require('node:assert/strict');
const { setImmediate: tick } = require('node:timers/promises');
const { setFlagsFromString } = require('node:v8');
const { runInNewContext } = require('node:vm');
const { createStore } = require('../src/renderer/state/store');

test('a projection holds identity over irrelevant edits and resubscribes to the latest state', () => {
  const original = [{ id: 'saved' }];
  const store = createStore({ playlists: original, position: 0 });
  const projection = store.selectSnapshot(({ playlists }) => ({ playlists }));
  const first = projection.getSnapshot();
  const notifications = [];
  const firstStop = projection.subscribe(() => notifications.push('first'));
  const secondStop = projection.subscribe(() => notifications.push('second'));

  store.setState({ position: 25 });
  assert.equal(projection.getSnapshot(), first);
  assert.deepEqual(notifications, []);
  firstStop();
  firstStop();
  store.setState({ playlists: [] });
  assert.deepEqual(notifications, ['second']);
  assert.equal(first.playlists, original);
  assert.equal(Object.isFrozen(first), true);
  secondStop();
  store.setState({ playlists: [{ id: 'new' }] });
  const stop = projection.subscribe(() => notifications.push('remount'));
  assert.deepEqual(projection.getSnapshot().playlists, [{ id: 'new' }]);
  assert.deepEqual(notifications, ['second']);
  stop();
});

test('inactive projections release deleted tracks while an unsubscribe function is retained', async () => {
  setFlagsFromString('--expose_gc');
  const collect = runInNewContext('gc');
  setFlagsFromString('--no-expose_gc');

  const store = createStore({ playlists: [{ id: 'old', songs: [{ id: 'track' }] }] });
  const projection = store.selectSnapshot(({ playlists }) => ({ playlists }));
  const stop = projection.subscribe(() => {});
  const references = (() => {
    const { playlists } = projection.getSnapshot();
    return [new WeakRef(playlists), new WeakRef(playlists[0]), new WeakRef(playlists[0].songs[0])];
  })();
  stop();
  store.setState({ playlists: [] });
  for (let i = 0; i < 6; i++) {
    await tick();
    collect();
  }
  assert.deepEqual(references.map(ref => ref.deref()), [undefined, undefined, undefined]);
  assert.deepEqual(projection.getSnapshot().playlists, []);
  stop();
});
