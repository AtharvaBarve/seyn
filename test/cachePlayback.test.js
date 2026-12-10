const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('valid cache hit returns a local source before provider resolution', () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'seyn-user-data-'));
  const electronPath = require.resolve('electron');
  require.cache[electronPath] = {
    id: electronPath,
    filename: electronPath,
    loaded: true,
    exports: { app: { getPath: () => userData, isPackaged: false } },
  };
  const media = require('../src/main/services/youtubeService');
  const cachedPath = media.audioPathById('cached-id');
  fs.writeFileSync(cachedPath, Buffer.concat([Buffer.from('ID3'), Buffer.alloc(128)]));

  const result = media.resolvePlaybackSource({ videoId: 'cached-id', requestId: 'cache-hit' });
  assert.deepEqual(result, { type: 'cache-file', path: cachedPath, videoId: 'cached-id' });
});
