const test = require('node:test');
const assert = require('node:assert/strict');
const { createQueueModel } = require('../src/renderer/queue/queueModel');

const track = (id) => ({ id, title: id, artist: 'Artist' });

test('upcoming excludes history and clear preserves previous', () => {
  const q = createQueueModel(['a','b','c'].map(track));
  const [a,b,c] = q.items;
  assert.deepEqual(q.upcoming(), q.items);
  q.setCurrent(b);
  assert.deepEqual(q.upcoming(), [c]);
  q.clearUpcoming();
  assert.equal(q.previous(), a);
  assert.equal(q.next(), null);
  assert.equal(q.setCurrent(c.entryId), null);
  assert.equal(q.current(), b);
});

test('move uses absolute item indices and protects history and current', () => {
  const q = createQueueModel(['a','b','c','d'].map(track));
  q.setCurrent(q.items[1]);
  for (const index of [0,1,NaN,2.5]) {
    assert.equal(q.move(index, 3), false);
    assert.equal(q.move(3, index), false);
  }
  assert.equal(q.move(3,2), true);
  assert.equal(q.next().track.id, 'd');
});

test('shuffle previews are stable, previous retraces selections, duplicates play once per cycle', () => {
  const q = createQueueModel(['a','b','b','d'].map(track));
  const first = q.items[0];
  q.setCurrent(first);
  q.setShuffle(true);
  const order = q.upcoming();
  const jump = order[2];
  q.setCurrent(jump.entryId);
  assert.equal(q.previous(), first);
  q.setCurrent(q.previous());
  assert.equal(q.next(), jump);
  const seen = new Set([first]);
  for (const entry of q.upcoming()) {
    assert.equal(q.next(), entry);
    q.setCurrent(q.next());
    seen.add(q.current());
  }
  assert.equal(seen.size, 4);
  assert.equal(q.next(), null);
  q.setRepeat('all');
  q.setCurrent(q.next());
  assert.equal(q.current(), first);
  assert.equal(q.upcoming().length, 3);
});

test('shuffle respects moves, play next, removal, clear and replace', () => {
  const q = createQueueModel(['a','b','c','d'].map(track));
  q.setCurrent(q.items[1]);
  q.setShuffle(true);
  const [a,b] = q.upcoming();
  assert.equal(q.move(q.items.indexOf(b), q.items.indexOf(a)), true);
  assert.equal(q.next(), b);
  const inserted = q.playNext(track('e'));
  assert.equal(q.next(), inserted);
  q.setCurrent(inserted);
  q.remove(b.entryId);
  assert.deepEqual(q.upcoming(), [a]);
  q.clearUpcoming();
  assert.equal(q.previous().track.id, 'b');
  assert.equal(q.next(), null);
  q.replace([track('x')], track('x'));
  assert.equal(q.previous(), null);
  assert.deepEqual(q.upcoming(), []);
});

test('queue uses stable entry identities and preserves duplicate tracks', () => {
  const queue = createQueueModel([track('one'), track('one'), track('two')]);
  assert.equal(queue.items.length, 3);
  assert.notEqual(queue.items[0].entryId, queue.items[1].entryId);
  queue.setCurrent(queue.items[0].entryId);
  const added = queue.playNext(track('one'));
  assert.equal(queue.items.filter((entry) => entry.track.id === 'one').length, 3);
  assert.equal(queue.items[1].entryId, added.entryId);
});

test('queue navigation is deterministic for repeat modes and boundaries', () => {
  const queue = createQueueModel([track('one'), track('two')]);
  queue.setCurrent(queue.items[0].entryId);
  assert.equal(queue.next().track.id, 'two');
  queue.setCurrent(queue.items[1].entryId);
  assert.equal(queue.next(), null);
  queue.setRepeat('all');
  assert.equal(queue.next().track.id, 'one');
  queue.setRepeat('one');
  assert.equal(queue.next(), null);
  assert.equal(queue.next({ automatic: true }).track.id, 'two');
  assert.equal(queue.previous().track.id, 'one');
  queue.setCurrent(queue.items[0]);
  assert.equal(queue.next().track.id, 'two');
  assert.equal(queue.next({ automatic: true }).track.id, 'one');
});

test('queue supports play-next, removal, reordering and clear-upcoming', () => {
  const queue = createQueueModel([track('one'), track('two'), track('three')]);
  queue.setCurrent(queue.items[0].entryId);
  const next = queue.playNext(track('next'));
  assert.equal(queue.items[1].entryId, next.entryId);
  assert.equal(queue.move(3, 1), true);
  assert.equal(queue.items[1].track.id, 'three');
  assert.equal(queue.remove(queue.items[3].entryId).track.id, 'two');
  assert.equal(queue.remove(queue.currentEntryId), null);
  queue.clearUpcoming();
  assert.equal(queue.items.length, 1);
  assert.equal(queue.items[0].track.id, 'one');
});
test('shuffle repeat-all wraps backwards and forwards without changing the cycle', () => {
  const q = createQueueModel(['a','b','c'].map(track));
  q.setCurrent(q.items[0]);
  q.setShuffle(true);
  q.setRepeat('all');
  const cycle = q.upcoming();
  q.setCurrent(q.previous());
  assert.equal(q.current(), cycle.at(-1));
  assert.equal(q.next(), q.items[0]);
  q.setCurrent(q.next());
  assert.deepEqual(q.upcoming(), cycle);
  q.setShuffle(false);
  assert.deepEqual(q.upcoming(), q.items.slice(1));
});
