const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createMetadataService,
  lyricsCacheKey,
  searchCacheKey,
} = require('../src/main/services/metadataService');

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

test('metadata cache shares concurrent requests and serves warm hits', async () => {
  let calls = 0;
  const service = createMetadataService({ now: () => 1000 });
  const execute = async () => { calls += 1; return [{ id: 'song' }]; };
  const first = service.request({ category: 'search', key: 'search|one', requestId: 'a', execute });
  const second = service.request({ category: 'search', key: 'search|one', requestId: 'b', execute });
  assert.deepEqual(await first, [{ id: 'song' }]);
  assert.deepEqual(await second, [{ id: 'song' }]);
  assert.equal(calls, 1);
  assert.deepEqual(await service.request({ category: 'search', key: 'search|one', requestId: 'c', execute }), [{ id: 'song' }]);
  assert.equal(calls, 1);
});

test('metadata cache expires entries and bounds category size', async () => {
  let now = 1000;
  let calls = 0;
  const service = createMetadataService({
    now: () => now,
    limits: { search: { maxEntries: 2, ttlMs: 100, emptyTtlMs: 20 } },
  });
  const fetch = (key, value) => service.request({ category: 'search', key, requestId: key, execute: async () => { calls += 1; return value; } });
  await fetch('a', ['a']);
  await fetch('b', ['b']);
  await fetch('c', ['c']);
  assert.deepEqual(service.stats().search, { entries: 2, maxEntries: 2 });
  await fetch('a', ['a']);
  assert.equal(calls, 4);
  now += 101;
  await fetch('c', ['c']);
  assert.equal(calls, 5);
  await fetch('empty', []);
  assert.equal(calls, 6);
  now += 21;
  await fetch('empty', []);
  assert.equal(calls, 7);
});

test('shared cancellation preserves other consumers and cancels the last consumer', async () => {
  const operation = deferred();
  const cancelled = [];
  const service = createMetadataService({ cancelRequest: (id) => { cancelled.push(id); return true; } });
  const execute = () => operation.promise;
  const first = service.request({ category: 'lyrics', key: 'lyrics|one', requestId: 'first', execute });
  const second = service.request({ category: 'lyrics', key: 'lyrics|one', requestId: 'second', execute });
  assert.equal(service.cancel('first'), true);
  await assert.rejects(first, (error) => error.code === 'cancelled');
  assert.deepEqual(cancelled, []);
  operation.resolve({ lyrics: 'ok', lines: [] });
  assert.deepEqual(await second, { lyrics: 'ok', lines: [] });

  const lastOperation = deferred();
  const last = service.request({ category: 'lyrics', key: 'lyrics|two', requestId: 'last', execute: () => lastOperation.promise });
  assert.equal(service.cancel('last'), true);
  await assert.rejects(last, (error) => error.code === 'cancelled');
  assert.equal(cancelled.length, 1);
  lastOperation.resolve(['late']);
  let replacementCalls = 0;
  const replacement = await service.request({
    category: 'lyrics',
    key: 'lyrics|two',
    requestId: 'replacement',
    execute: async () => { replacementCalls += 1; return { lyrics: 'fresh', lines: [] }; },
  });
  assert.deepEqual(replacement, { lyrics: 'fresh', lines: [] });
  assert.equal(replacementCalls, 1);
});

test('timeouts and provider failures are not cached', async () => {
  let calls = 0;
  const service = createMetadataService({ timeoutMs: 5, cancelRequest: () => true });
  const slow = service.request({ category: 'similar', key: 'slow', requestId: 'slow', execute: () => new Promise(() => {}) });
  await assert.rejects(slow, (error) => error.code === 'timeout');

  const failing = () => service.request({
    category: 'similar',
    key: 'failure',
    requestId: `failure-${++calls}`,
    execute: async () => { throw new Error('network failure'); },
  });
  await assert.rejects(failing(), /network failure/);
  await assert.rejects(failing(), /network failure/);
  assert.equal(calls, 2);
  assert.equal(service.invalidate('similar', 'failure'), false);
});

test('cache keys separate metadata categories and normalized search inputs', () => {
  assert.equal(searchCacheKey('  Hello   World ', 'youtube-music', 'search'), searchCacheKey('hello world', 'youtube-music', 'search'));
  assert.notEqual(searchCacheKey('hello world', 'youtube-music', 'search'), searchCacheKey('hello world', 'youtube-music', 'similar'));
  assert.notEqual(searchCacheKey('hello world', 'youtube-music'), searchCacheKey('hello world', 'youtube'));
  assert.notEqual(lyricsCacheKey('video', 'youtube-music', 'en'), lyricsCacheKey('video', 'youtube-music', 'hi'));
});

test('different metadata keys run independently', async () => {
  const first = deferred();
  const second = deferred();
  let calls = 0;
  const service = createMetadataService();
  const firstRequest = service.request({ category: 'search', key: 'first', requestId: 'first', execute: () => { calls += 1; return first.promise; } });
  const secondRequest = service.request({ category: 'search', key: 'second', requestId: 'second', execute: () => { calls += 1; return second.promise; } });
  assert.equal(calls, 2);
  first.resolve(['one']);
  second.resolve(['two']);
  assert.deepEqual(await firstRequest, ['one']);
  assert.deepEqual(await secondRequest, ['two']);
});
