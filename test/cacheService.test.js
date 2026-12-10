const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createCacheService } = require('../src/main/services/cacheService');
const { getValidCachedAudioPath } = require('../src/main/services/audioCacheValidation');

test('cache clear preserves explicitly protected files', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'seyn-cache-'));
  const protectedPath = path.join(directory, 'protected.mp3');
  const removablePath = path.join(directory, 'removable.mp3');
  fs.writeFileSync(protectedPath, 'keep');
  fs.writeFileSync(removablePath, 'remove');

  const result = createCacheService(directory).clear([protectedPath]);

  assert.deepEqual(result, { removed: 1 });
  assert.equal(fs.existsSync(protectedPath), true);
  assert.equal(fs.existsSync(removablePath), false);
});

test('stale provider temporary files are cleaned without touching protected or unrelated files', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'seyn-cache-cleanup-'));
  const stale = path.join(directory, 'video.mp3.request.part');
  const protectedPath = path.join(directory, 'active.mp3.request.part.mp3');
  const unrelated = path.join(directory, 'notes.tmp');
  fs.writeFileSync(stale, 'partial');
  fs.writeFileSync(protectedPath, 'partial');
  fs.writeFileSync(unrelated, 'keep');
  const oldTime = new Date(0);
  fs.utimesSync(stale, oldTime, oldTime);
  fs.utimesSync(protectedPath, oldTime, oldTime);

  const result = createCacheService(directory, { now: () => 2 * 24 * 60 * 60 * 1000 })
    .cleanupTemporaryFiles({ maxAgeMs: 24 * 60 * 60 * 1000, protectedPaths: [protectedPath] });
  assert.deepEqual(result, { removed: 1 });
  assert.equal(fs.existsSync(stale), false);
  assert.equal(fs.existsSync(protectedPath), true);
  assert.equal(fs.existsSync(unrelated), true);
});

test('size eviction removes oldest eligible files and reports protected overflow', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'seyn-cache-eviction-'));
  const oldest = path.join(directory, 'oldest.mp3');
  const newest = path.join(directory, 'newest.jpg');
  fs.writeFileSync(oldest, '12345678');
  fs.writeFileSync(newest, '12345678');
  fs.utimesSync(oldest, new Date(0), new Date(0));
  fs.utimesSync(newest, new Date(1000), new Date(1000));
  const cache = createCacheService(directory, { maxBytes: 10 });
  const result = cache.enforceLimit([newest]);
  assert.equal(result.removed, 1);
  assert.equal(fs.existsSync(oldest), false);
  assert.equal(fs.existsSync(newest), true);

  const overflow = createCacheService(directory, { maxBytes: 1 }).enforceLimit([newest]);
  assert.equal(overflow.overLimit, true);
  assert.equal(fs.existsSync(newest), true);
});

test('audio cache validation accepts supported signatures and rejects invalid entries', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'seyn-audio-cache-'));
  const valid = path.join(directory, 'valid-id.mp3');
  const empty = path.join(directory, 'empty-id.mp3');
  const invalid = path.join(directory, 'invalid-id.mp3');
  const outside = path.join(os.tmpdir(), 'outside-id.mp3');
  fs.writeFileSync(valid, Buffer.concat([Buffer.from('ID3'), Buffer.alloc(128)]));
  fs.writeFileSync(empty, '');
  fs.writeFileSync(invalid, 'not audio');
  fs.writeFileSync(outside, Buffer.from('ID3audio'));

  assert.equal(getValidCachedAudioPath('valid-id', directory), valid);
  assert.equal(getValidCachedAudioPath('empty-id', directory, { removeInvalid: true }), null);
  assert.equal(fs.existsSync(empty), false);
  assert.equal(getValidCachedAudioPath('invalid-id', directory, { removeInvalid: true }), null);
  assert.equal(fs.existsSync(invalid), false);
  assert.equal(getValidCachedAudioPath('../outside-id', directory), null);
  assert.equal(fs.existsSync(outside), true);
  fs.unlinkSync(outside);
});
