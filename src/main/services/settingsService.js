const fs = require('fs');
const path = require('path');
const { randomUUID } = require('node:crypto');
const { isPlainObject, mergeSettings, normalizeSettings } = require('../../shared/validation');

function readFile(filePath) {
  if (!filePath) return { status: 'missing' };
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!isPlainObject(parsed)) return { status: 'unreadable' };
    return { status: 'valid', settings: normalizeSettings(parsed) };
  } catch (error) {
    return { status: error.code === 'ENOENT' ? 'missing' : 'unreadable' };
  }
}

function writeAtomically(filePath, settings) {
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporaryPath, `${JSON.stringify(settings, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    fs.renameSync(temporaryPath, filePath);
  } finally {
    // Keep the original write error if cleanup also fails.
    try { fs.unlinkSync(temporaryPath); } catch { /* The temporary file may already be gone. */ }
  }
}

function createSettingsService(settingsPath, legacySettingsPath = null, { onProblem = () => {} } = {}) {
  const backupPath = `${settingsPath}.bak`;
  let savesBlocked = false;

  function saveBackup(settings) {
    try {
      writeAtomically(backupPath, settings);
    } catch (error) {
      onProblem('backup-failed', error);
    }
  }

  function load() {
    const primary = readFile(settingsPath);
    if (primary.status === 'valid') return { settings: primary.settings, primary };

    const backup = readFile(backupPath);
    if (backup.status === 'valid') return { settings: backup.settings, primary };

    if (primary.status === 'missing' && backup.status === 'missing') {
      const legacy = readFile(legacySettingsPath);
      if (legacy.status === 'valid') return { settings: legacy.settings, primary };
      if (legacy.status === 'missing') return { settings: normalizeSettings(), primary };
    }

    if (!savesBlocked) {
      savesBlocked = true;
      onProblem('unreadable');
    }
    return { settings: normalizeSettings(), primary };
  }

  function read() {
    const { settings, primary } = load();
    // Protect existing installations as soon as they read their settings.
    if (!savesBlocked && primary.status === 'valid' && !fs.existsSync(backupPath)) saveBackup(settings);
    return settings;
  }

  function commit(nextSettings, primary) {
    if (savesBlocked) throw new Error('Settings could not be recovered. Saving is disabled until restart.');
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
    if (primary.status === 'unreadable') {
      const archivePath = `${settingsPath}.corrupt-${randomUUID()}`;
      fs.copyFileSync(settingsPath, archivePath, fs.constants.COPYFILE_EXCL);
    }
    const normalized = normalizeSettings(nextSettings);
    writeAtomically(settingsPath, normalized);
    saveBackup(normalized);
    return normalized;
  }

  function write(nextSettings) {
    return commit(nextSettings, load().primary);
  }

  function update(patch) {
    const { settings, primary } = load();
    return commit(mergeSettings(settings, patch), primary);
  }

  return { read, write, update };
}

module.exports = { createSettingsService };
