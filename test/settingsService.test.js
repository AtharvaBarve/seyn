const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createSettingsService } = require('../src/main/services/settingsService');

test('settings service writes atomically and recovers invalid data', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'seyn-settings-'));
  const service = createSettingsService(path.join(directory, 'settings.json'));
  assert.equal(service.read().volume, 0.8);
  service.update({ volume: 0.3, theme: 'light' });
  assert.equal(service.read().volume, 0.3);
  assert.equal(service.read().theme, 'light');
  fs.writeFileSync(path.join(directory, 'settings.json'), '{broken');
  assert.equal(service.read().volume, 0.8);
});
