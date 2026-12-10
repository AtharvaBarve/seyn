const { execFile } = require('child_process');

const executableCache = new Map();
const overrideNames = {
  python: 'SEYN_PYTHON',
  ffmpeg: 'SEYN_FFMPEG',
  'yt-dlp': 'SEYN_YTDLP',
};

function getExecutableCandidates(tool, platform = process.platform, environment = process.env) {
  const overrides = environment[overrideNames[tool]];
  if (overrides) return [overrides];

  if (tool === 'python') {
    return platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python'];
  }
  if (tool === 'yt-dlp') {
    return platform === 'win32' ? ['yt-dlp.exe', 'yt-dlp'] : ['yt-dlp'];
  }
  return [...new Set([platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg', 'ffmpeg'])];
}

function findOnPath(candidate) {
  const locator = process.platform === 'win32' ? 'where.exe' : 'which';
  return new Promise((resolve, reject) => {
    execFile(locator, [candidate], { windowsHide: true }, (error, stdout) => {
      if (error) {
        reject(error);
        return;
      }
      const resolved = String(stdout || '').split(/\r?\n/).find(Boolean);
      if (resolved) resolve(resolved.trim());
      else reject(new Error(`Executable not found: ${candidate}`));
    });
  });
}

async function resolveExecutable(tool) {
  if (executableCache.has(tool)) return executableCache.get(tool);
  const candidates = getExecutableCandidates(tool);
  const override = candidates.length === 1 && candidates[0] === process.env[overrideNames[tool]];
  if (override) {
    executableCache.set(tool, candidates[0]);
    return candidates[0];
  }
  for (const candidate of candidates) {
    try {
      const resolved = await findOnPath(candidate);
      executableCache.set(tool, resolved);
      return resolved;
    } catch (error) {
      // Try the next platform-appropriate candidate.
    }
  }
  throw new Error(`Unable to find ${tool}. Configure ${overrideNames[tool]}.`);
}

function clearExecutableCache() {
  executableCache.clear();
}

module.exports = { clearExecutableCache, getExecutableCandidates, resolveExecutable };
