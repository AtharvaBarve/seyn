const test = require('node:test');
const assert = require('node:assert/strict');
const { createStore } = require('../src/renderer/state/store');

test('Settings snapshots ignore position, retain old values, and unsubscribe', () => {
  const canonical = { volume: 0.8, theme: 'dark', position: 0 };
  const store = createStore(canonical);
  const { getSnapshot, subscribe } = store.selectSnapshot(({ volume, theme }) => ({ volume, theme }));
  const first = getSnapshot();
  let notifications = 0;
  const unsubscribe = subscribe(() => notifications++);

  function update(patch) {
    store.setState((state) => Object.assign(state, patch));
  }
  for (let position = 1; position <= 100; position++) update({ position });
  assert.equal(notifications, 0);
  assert.equal(getSnapshot(), first);

  update({ volume: 0.25 });
  const second = getSnapshot();
  assert.equal(notifications, 1);
  assert.notEqual(second, first);
  assert.deepEqual(second, { volume: 0.25, theme: 'dark' });
  assert.deepEqual(first, { volume: 0.8, theme: 'dark' });
  assert.equal(Object.isFrozen(first), true);
  assert.equal(store.getState(), canonical);

  unsubscribe();
  update({ theme: 'oled' });
  assert.equal(notifications, 1);
  assert.equal(getSnapshot().theme, 'oled');
});
