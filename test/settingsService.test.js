const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createSettingsService } = require('../src/main/services/settingsService');

function createFixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'seyn-settings-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const settingsPath = path.join(directory, 'settings.json');
  return { directory, settingsPath, backupPath: `${settingsPath}.bak` };
}

const savedLibrary = {
  playlists: [{ id: 'playlist-1', name: 'Favourites', songs: [{ id: 'song-1' }] }],
  liked: ['song-1'],
  likedSongs: [{ id: 'song-1' }],
  history: [{ id: 'song-1', playedAt: 123 }],
};

test('a corrupt primary is preserved and subsequent saves retain library data', (t) => {
  const { directory, settingsPath, backupPath } = createFixture(t);
  const service = createSettingsService(settingsPath);
  assert.equal(service.read().volume, 0.8);
  service.update({ ...savedLibrary, volume: 0.3, theme: 'light' });

  fs.writeFileSync(settingsPath, '{broken');
  const reopened = createSettingsService(settingsPath);
  assert.equal(reopened.read().volume, 0.3);
  assert.equal(fs.readFileSync(settingsPath, 'utf8'), '{broken');

  const updated = reopened.update({ volume: 0.5 });
  for (const [field, value] of Object.entries(savedLibrary)) {
    assert.deepEqual(updated[field], value);
  }
  assert.equal(updated.volume, 0.5);
  assert.equal(updated.theme, 'light');
  assert.deepEqual(JSON.parse(fs.readFileSync(settingsPath, 'utf8')), updated);
  assert.deepEqual(JSON.parse(fs.readFileSync(backupPath, 'utf8')), updated);
  const archives = fs.readdirSync(directory).filter(name => name.startsWith('settings.json.corrupt-'));
  assert.equal(archives.length, 1);
  assert.equal(fs.readFileSync(path.join(directory, archives[0]), 'utf8'), '{broken');
});

test('first read backs up pre-existing settings and can recover a missing primary', (t) => {
  const { settingsPath } = createFixture(t);
  fs.writeFileSync(settingsPath, JSON.stringify(savedLibrary));
  assert.deepEqual(createSettingsService(settingsPath).read().playlists, savedLibrary.playlists);
  fs.unlinkSync(settingsPath);
  assert.deepEqual(createSettingsService(settingsPath).update({ theme: 'light' }).playlists, savedLibrary.playlists);
});

test('unrecoverable files are left untouched and writes are blocked for the session', (t) => {
  const { settingsPath, backupPath } = createFixture(t);
  const problems = [];
  fs.writeFileSync(settingsPath, '{broken');
  fs.writeFileSync(backupPath, '[]');
  const service = createSettingsService(settingsPath, null, { onProblem: (problem) => problems.push(problem) });

  assert.equal(service.read().volume, 0.8);
  assert.throws(() => service.update({ volume: 0.4 }), /Saving is disabled/);
  assert.throws(() => service.write({ volume: 0.6 }), /Saving is disabled/);
  assert.deepEqual(problems, ['unreadable']);
  assert.equal(fs.readFileSync(settingsPath, 'utf8'), '{broken');
  assert.equal(fs.readFileSync(backupPath, 'utf8'), '[]');

  fs.writeFileSync(settingsPath, JSON.stringify(savedLibrary));
  assert.throws(() => service.update({ volume: 0.4 }), /Saving is disabled/);
  assert.deepEqual(createSettingsService(settingsPath).update({ volume: 0.4 }).liked, savedLibrary.liked);
});

test('a first save keeps data imported from the legacy file', (t) => {
  const { directory, settingsPath, backupPath } = createFixture(t);
  const legacyPath = path.join(directory, 'vitune-settings.json');
  fs.writeFileSync(legacyPath, JSON.stringify(savedLibrary));
  const updated = createSettingsService(settingsPath, legacyPath).update({ volume: 0.4 });
  assert.deepEqual(updated.playlists, savedLibrary.playlists);
  assert.deepEqual(JSON.parse(fs.readFileSync(backupPath, 'utf8')), updated);
});
