const fs = require('fs');
const path = require('path');
const { isSafeVideoId } = require('../../shared/validation');

function isRegularCacheFile(filePath, cacheDirectory) {
  try {
    return path.dirname(path.resolve(filePath)) === path.resolve(cacheDirectory)
      && fs.statSync(filePath).isFile();
  } catch (error) {
    return false;
  }
}

function hasSupportedAudioSignature(filePath, cacheDirectory) {
  if (!isRegularCacheFile(filePath, cacheDirectory)) return false;
  let handle;
  try {
    handle = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(12);
    const bytesRead = fs.readSync(handle, header, 0, header.length, 0);
    if (bytesRead < 4) return false;
    if (header.subarray(0, 3).toString() === 'ID3') return true;
    if (header.subarray(0, 4).toString() === 'OggS') return true;
    if (header.subarray(0, 4).toString() === 'fLaC') return true;
    if (header.subarray(0, 4).toString() === 'RIFF' && header.subarray(8, 12).toString() === 'WAVE') return true;
    return header[0] === 0xff && (header[1] & 0xe0) === 0xe0;
  } catch (error) {
    return false;
  } finally {
    if (handle !== undefined) {
      try { fs.closeSync(handle); } catch (error) { /* best effort */ }
    }
  }
}

function getValidCachedAudioPath(videoId, cacheDirectory, { removeInvalid = false } = {}) {
  if (!isSafeVideoId(videoId)) return null;
  const filePath = path.join(cacheDirectory, `${videoId}.mp3`);
  if (!isRegularCacheFile(filePath, cacheDirectory)) return null;
  let valid = false;
  try {
    valid = fs.statSync(filePath).size >= 128 && hasSupportedAudioSignature(filePath, cacheDirectory);
  } catch (error) {
    valid = false;
  }
  if (valid) return filePath;
  if (removeInvalid) {
    try { fs.unlinkSync(filePath); } catch (error) { /* best effort */ }
  }
  return null;
}

module.exports = {
  getValidCachedAudioPath,
  hasSupportedAudioSignature,
  isRegularCacheFile,
};
