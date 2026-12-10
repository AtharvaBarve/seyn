const fs = require('fs');
const path = require('path');
const { DEFAULT_SETTINGS, mergeSettings, normalizeSettings } = require('../../shared/validation');

function createSettingsService(settingsPath, legacySettingsPath = null) {
  function ensureParentDirectory() {
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  }

  function read() {
    try {
      const sourcePath = fs.existsSync(settingsPath) ? settingsPath : legacySettingsPath;
      if (!sourcePath) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
      return normalizeSettings(parsed);
    } catch (error) {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function write(nextSettings) {
    ensureParentDirectory();
    const normalized = normalizeSettings(nextSettings);
    const temporaryPath = `${settingsPath}.${process.pid}.tmp`;
    fs.writeFileSync(temporaryPath, `${JSON.stringify(normalized, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(temporaryPath, settingsPath);
    return normalized;
  }

  function update(patch) {
    return write(mergeSettings(read(), patch));
  }

  return { read, write, update };
}

module.exports = { createSettingsService };
