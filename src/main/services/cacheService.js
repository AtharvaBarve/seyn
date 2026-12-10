const fs = require('fs');
const path = require('path');

const DEFAULT_MAX_BYTES = 1024 * 1024 * 1024;
const TEMPORARY_FILE_PATTERN = /^[A-Za-z0-9_-]{1,128}\.mp3\.[A-Za-z0-9_-]{1,128}\.part(?:\.mp3)?$/;

function createCacheService(cacheDirectory, { maxBytes = DEFAULT_MAX_BYTES, now = () => Date.now() } = {}) {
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
        const stats = fs.statSync(filePath);
        return { name: entry.name, path: filePath, size: stats.size, mtimeMs: stats.mtimeMs };
      });
  }

  function isWithinCache(filePath) {
    return Boolean(filePath) && path.dirname(path.resolve(filePath)) === path.resolve(cacheDirectory);
  }

  function isTemporaryFileName(name) {
    return TEMPORARY_FILE_PATTERN.test(String(name || ''));
  }

  function cleanupTemporaryFiles({ maxAgeMs = 24 * 60 * 60 * 1000, protectedPaths = [] } = {}) {
    const protectedSet = new Set(protectedPaths.filter(isWithinCache).map((filePath) => path.resolve(filePath)));
    const cutoff = now() - Math.max(0, maxAgeMs);
    let removed = 0;
    if (!fs.existsSync(cacheDirectory)) return { removed };
    for (const file of listFiles()) {
      if (!isTemporaryFileName(file.name) || protectedSet.has(path.resolve(file.path))) continue;
      try {
        if (fs.statSync(file.path).mtimeMs <= cutoff) {
          fs.unlinkSync(file.path);
          removed += 1;
        }
      } catch (error) {
        // Cleanup is best-effort and must not block startup.
      }
    }
    return { removed };
  }

  function enforceLimit(protectedPaths = []) {
    const protectedSet = new Set(protectedPaths.filter(Boolean).map((filePath) => path.resolve(filePath)));
    const files = listFiles();
    const totalBytes = files.reduce((total, file) => total + file.size, 0);
    const limit = Number.isFinite(maxBytes) && maxBytes >= 0 ? maxBytes : DEFAULT_MAX_BYTES;
    if (totalBytes <= limit) return { totalBytes, limitBytes: limit, removed: 0, overLimit: false };

    // This is oldest-modification-time eviction, not true LRU. Access times
    // are deliberately not maintained by this simple filesystem cache.
    const candidates = files
      .filter((file) => /\.(?:mp3|jpg)$/i.test(file.name) && !isTemporaryFileName(file.name))
      .filter((file) => !protectedSet.has(path.resolve(file.path)))
      .sort((a, b) => a.mtimeMs - b.mtimeMs);
    let currentBytes = totalBytes;
    let removed = 0;
    for (const file of candidates) {
      if (currentBytes <= limit) break;
      try {
        fs.unlinkSync(file.path);
        currentBytes -= file.size;
        removed += 1;
      } catch (error) {
        // Continue evicting other eligible entries.
      }
    }
    return {
      totalBytes: currentBytes,
      limitBytes: limit,
      removed,
      overLimit: currentBytes > limit,
    };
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

  return {
    ensureDirectory,
    listFiles,
    clear,
    removeFiles,
    cleanupTemporaryFiles,
    enforceLimit,
    isWithinCache,
    isTemporaryFileName,
  };
}

module.exports = { DEFAULT_MAX_BYTES, TEMPORARY_FILE_PATTERN, createCacheService };
