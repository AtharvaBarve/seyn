const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createCacheService } = require('../src/main/services/cacheService');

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
