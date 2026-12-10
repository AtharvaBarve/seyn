const fs = require('fs');
const path = require('path');

function createCacheService(cacheDirectory) {
  function ensureDirectory() {
    fs.mkdirSync(cacheDirectory, { recursive: true });
    return cacheDirectory;
  }

  function listFiles() {
    if (!fs.existsSync(cacheDirectory)) return [];
    return fs.readdirSync(cacheDirectory, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => {
        const filePath = path.join(cacheDirectory, entry.name);
        return { name: entry.name, path: filePath, size: fs.statSync(filePath).size };
      });
  }

  function clear(excludedPaths = []) {
    const excluded = new Set(
      excludedPaths
        .filter(Boolean)
        .map((filePath) => path.resolve(filePath)),
    );
    let removed = 0;
    for (const file of listFiles()) {
      if (excluded.has(path.resolve(file.path))) continue;
      fs.unlinkSync(file.path);
      removed += 1;
    }
    return { removed };
  }

  function removeFiles(filePaths) {
    let removed = 0;
    for (const filePath of filePaths) {
      if (!filePath || path.dirname(filePath) !== path.resolve(cacheDirectory)) continue;
      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        fs.unlinkSync(filePath);
        removed += 1;
      }
    }
    return { removed };
  }

  return { ensureDirectory, listFiles, clear, removeFiles };
}

module.exports = { createCacheService };
