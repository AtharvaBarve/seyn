const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

if (Number(process.versions.node.split('.')[0]) < 24) {
  test.skip('SQLite profile tests require Node 24+ or Electron 42', () => {});
} else {
  const { DatabaseSync } = require('node:sqlite');
  const { createProfileService } = require('../src/main/services/profileService');
  const readDisk = require('../qa/read-profile.cjs');

  function fixture(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seyn-profile-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
  }

  test('imports once, persists order, and clears history and counts together', t => {
    const dir = fixture(t);
    const file = path.join(dir, 'settings.json');
    const song = { id: 'a', playedAt: 12 };
    const library = { history: [song], playCounts: { a: 2 }, liked: ['a'], likedSongs: [song],
      playlists: [{ id: 'p', songs: [song] }] };
    fs.writeFileSync(file, JSON.stringify(library));
    const service = createProfileService(dir);
    const history = [{ id: 'b' }, song];
    service.update({ history, playCounts: { a: 2, b: 1 } });
    service.update({ volume: 0.2 });
    assert.deepEqual(readDisk(dir).history, history);
    service.close();
    assert.deepEqual(JSON.parse(fs.readFileSync(file)).history, history);
    fs.writeFileSync(file, '{}');
    const reopened = createProfileService(dir);
    assert.deepEqual(reopened.read().history, history);
    reopened.update({ history: [], playCounts: {} });
    reopened.close();
    const saved = readDisk(dir);
    assert.deepEqual(saved.history, []);
    assert.deepEqual(saved.playCounts, {});
    assert.deepEqual(saved.playlists, library.playlists);
    assert.deepEqual(saved.likedSongs, library.likedSongs);
    assert.equal(saved.volume, 0.2);
  });

  test('a failed count write rolls back the history change', t => {
    const dir = fixture(t);
    const service = createProfileService(dir);
    const db = new DatabaseSync(path.join(dir, 'seyn.sqlite'));
    db.exec("CREATE TRIGGER fail BEFORE INSERT ON play_counts BEGIN SELECT RAISE(ABORT, 'full'); END");
    db.close();
    assert.throws(() => service.update({ history: [{ id: 'a' }], playCounts: { a: 1 } }), /full/);
    assert.deepEqual(service.read().history, []);
    assert.deepEqual(readDisk(dir).history, []);
    service.close();
  });

  test('invalid JSON blocks migration until recovery, then imports the backup', t => {
    const dir = fixture(t);
    const file = path.join(dir, 'settings.json');
    fs.writeFileSync(file, '{');
    const blocked = createProfileService(dir);
    assert.throws(() => blocked.update({ volume: 1 }), /disabled/);
    fs.writeFileSync(file + '.bak', '{"theme":"light"}');
    const service = createProfileService(dir);
    assert.equal(service.read().theme, 'light');
    service.close();
  });
}
