const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { readProfile } = require('../src/main/services/profileService');

module.exports = function readSavedProfile(directory) {
  const db = new DatabaseSync(path.join(directory, 'seyn.sqlite'), { readOnly: true });
  try { return readProfile(db); } finally { db.close(); }
};
