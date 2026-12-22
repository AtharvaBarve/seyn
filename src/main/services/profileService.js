const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createSettingsService } = require('./settingsService');
const { normalizeSettings, mergeSettings } = require('../../shared/validation');

// Only these fixed table names are interpolated into SQL.
const collections = ['history', 'liked', 'likedSongs', 'playlists'];

function readProfile(db) {
  const settings = JSON.parse(db.prepare('SELECT data FROM preferences WHERE id = 1').get().data);
  for (const table of collections) {
    settings[table] = db.prepare(`SELECT data FROM ${table} ORDER BY position DESC`).all()
      .map(row => JSON.parse(row.data));
  }
  settings.playCounts = Object.fromEntries(db.prepare('SELECT track, plays FROM play_counts').all()
    .map(row => [row.track, JSON.parse(row.plays)]));
  return normalizeSettings(settings);
}

function transaction(db, run) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = run();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}

function persist(db, next, previous = {}, patch = next) {
  const { history, liked, likedSongs, playlists, playCounts, ...preferences } = next;
  db.prepare(`INSERT INTO preferences VALUES (1, ?)
    ON CONFLICT(id) DO UPDATE SET data = excluded.data WHERE data <> excluded.data`)
    .run(JSON.stringify(preferences));

  for (const table of collections) {
    if (!Object.hasOwn(patch ?? {}, table)) continue;
    const rows = next[table];
    const old = previous[table] || [];
    if (rows.length < old.length) db.prepare(`DELETE FROM ${table} WHERE position >= ?`).run(rows.length);
    const put = db.prepare(`INSERT OR REPLACE INTO ${table} VALUES (?, ?)`);
    // New history entries are prepended. Number from the tail so existing rows stay put.
    for (let i = 0; i < rows.length; i++) {
      const item = rows.at(-1 - i);
      const prior = old.at(-1 - i);
      if (item === prior) continue;
      const encoded = JSON.stringify(item);
      if (encoded !== JSON.stringify(prior)) put.run(i, encoded);
    }
  }
  const counts = previous.playCounts || {};
  if (counts === playCounts) return;
  const remove = db.prepare('DELETE FROM play_counts WHERE track = ?');
  for (const key of Object.keys(counts)) {
    if (!Object.hasOwn(playCounts, key)) remove.run(key);
  }
  const put = db.prepare('INSERT OR REPLACE INTO play_counts VALUES (?, ?)');
  for (const [key, count] of Object.entries(playCounts)) {
    if (count !== counts[key]) put.run(key, JSON.stringify(count));
  }
}

function createProfileService(directory, { onProblem = () => {} } = {}) {
  const file = path.join(directory, 'seyn.sqlite');
  let blocked = false;
  const snapshot = createSettingsService(path.join(directory, 'settings.json'),
    path.join(directory, 'vitune-settings.json'), {
      onProblem(problem, error) {
        if (problem === 'unreadable' && current) return;
        if (problem === 'unreadable') blocked = true;
        onProblem(problem, error);
      },
    });
  let db;
  let current;
  let timer;
  let version;
  const dataVersion = () => db.prepare('PRAGMA data_version').get().data_version;
  try {
    fs.mkdirSync(directory, { recursive: true });
    fs.closeSync(fs.openSync(file, 'a', 0o600));
    db = new DatabaseSync(file);
    db.exec('PRAGMA busy_timeout = 3000');
    current = transaction(db, () => {
      version = dataVersion();
      const schema = db.prepare('PRAGMA user_version').get().user_version;
      if (schema === 1) return readProfile(db);
      if (schema !== 0) throw new Error('Unsupported profile version');
      const initial = snapshot.read();
      if (blocked) throw new Error('Cannot import settings');
      db.exec(`CREATE TABLE preferences (id INTEGER PRIMARY KEY, data TEXT NOT NULL);
        CREATE TABLE play_counts (track TEXT PRIMARY KEY, plays TEXT NOT NULL);
        PRAGMA user_version = 1;`);
      for (const table of collections) {
        db.exec(`CREATE TABLE ${table} (position INTEGER PRIMARY KEY, data TEXT NOT NULL)`);
      }
      persist(db, initial);
      return initial;
    });
  } catch (error) {
    db?.close();
    if (!blocked) onProblem('unreadable', error);
    return {
      read: () => normalizeSettings(),
      update() { throw new Error('Saving is disabled until restart.'); },
      close() {},
    };
  }

  // Another Seyn process may have committed since our previous read.
  function read() {
    const latest = dataVersion();
    if (version !== latest) {
      current = readProfile(db);
      version = latest;
    }
    return current;
  }

  function backup() {
    clearTimeout(timer);
    timer = null;
    try { snapshot.write(read()); } catch (error) { onProblem('backup-failed', error); }
  }

  function update(patch) {
    current = transaction(db, () => {
      const next = mergeSettings(read(), patch);
      persist(db, next, current, patch);
      return next;
    });
    timer ??= setTimeout(backup, 2000);
    return current;
  }

  return {
    read,
    update,
    close() {
      if (timer) backup();
      db.close();
    },
  };
}

module.exports = { createProfileService, readProfile };
