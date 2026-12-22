const { app } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const { performance } = require('perf_hooks');
const ytSearch = require('yt-search');
const { resolveExecutable } = require('./runtimeService');

function createYoutubeMetadataService({ emitPerformanceMetric }) {
  const PYTHON_RUNTIME_DIR = path.join(
    app.isPackaged
      ? process.resourcesPath
      : path.join(__dirname, '..', '..', '..'),
    'python-runtime'
  );
  const activePythonProcesses = new Map();

  function formatQuery(query, source = 'youtube-music') {
    const trimmed = String(query || '').trim();
    if (!trimmed) return '';
    return source === 'youtube' ? trimmed : `${trimmed} song`;
  }

  async function spawnPython(scriptPath, args, requestId = '') {
    const startupStartedAt = performance.now();
    const pythonExecutable = await resolveExecutable('python');
    const child = spawn(pythonExecutable, [scriptPath, ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      env: {
        ...process.env,
        PYTHONPATH: PYTHON_RUNTIME_DIR,
      },
    });
    if (requestId) {
      if (!activePythonProcesses.has(requestId)) activePythonProcesses.set(requestId, new Set());
      activePythonProcesses.get(requestId).add(child);
      const removeChild = () => {
        const processes = activePythonProcesses.get(requestId);
        processes?.delete(child);
        if (processes?.size === 0) activePythonProcesses.delete(requestId);
      };
      child.once('close', removeChild);
      child.once('error', removeChild);
    }
    child.once('spawn', () => emitPerformanceMetric({
      requestId,
      operation: 'python-process',
      phase: 'spawned',
      durationMs: performance.now() - startupStartedAt,
      executable: path.basename(pythonExecutable),
    }));
    return child;
  }

  function handlePythonDiagnostic(chunk, requestId) {
    String(chunk).split(/\r?\n/).forEach((line) => {
      const prefix = '[seyn-python] ';
      if (!line.startsWith(prefix)) return;
      try {
        const diagnostic = JSON.parse(line.slice(prefix.length));
        emitPerformanceMetric({
          requestId,
          operation: 'python',
          phase: diagnostic.phase || 'unknown',
          durationMs: Number.isFinite(diagnostic.elapsedMs) ? diagnostic.elapsedMs : undefined,
        });
      } catch (error) {
        // Diagnostic output must never interfere with the provider response.
      }
    });
  }

  function spawnYtMusicSearch(args, requestId = '') {
    const scriptRoot = app.isPackaged
      ? path.join(process.resourcesPath, 'scripts')
      : path.join(__dirname, '..', '..', '..', 'scripts');

    const scriptPath = path.join(scriptRoot, 'ytmusic_search.py');

    return new Promise((resolve, reject) => {
      spawnPython(scriptPath, args, requestId).then((child) => {
        let stdout = '';
        let stderr = '';

        child.stdout.on('data', (chunk) => {
          stdout += chunk.toString();
        });

        child.stderr.on('data', (chunk) => {
          stderr += chunk.toString();
          handlePythonDiagnostic(chunk, requestId);
        });

        child.on('close', (code) => {
          if (code !== 0) {
            reject(new Error(stderr.trim() || 'ytmusic search failed'));
            return;
          }

          try {
            const parsed = JSON.parse(stdout.trim() || '[]');
            emitPerformanceMetric({
              requestId,
              operation: 'metadata-search',
              phase: 'completed',
              resultCount: Array.isArray(parsed) ? parsed.length : 0,
            });
            resolve(Array.isArray(parsed) ? parsed : []);
          } catch (error) {
            reject(new Error('Unable to parse YT Music search response'));
          }
        });

        child.on('error', (error) => reject(error));
      }).catch(reject);
    });
  }

  function spawnYtMusicLyrics(videoId, requestId = '') {
    const scriptRoot = app.isPackaged
      ? path.join(process.resourcesPath, 'scripts')
      : path.join(__dirname, '..', '..', '..', 'scripts');

    const scriptPath = path.join(scriptRoot, 'ytmusic_lyrics.py');

    return new Promise((resolve, reject) => {
      spawnPython(scriptPath, [videoId], requestId).then((child) => {
        let stdout = '';
        let stderr = '';

        child.stdout.on('data', (chunk) => {
          stdout += chunk.toString();
        });

        child.stderr.on('data', (chunk) => {
          stderr += chunk.toString();
          handlePythonDiagnostic(chunk, requestId);
        });

        child.on('close', (code) => {
          if (code !== 0) {
            reject(new Error(stderr.trim() || 'ytmusic lyrics failed'));
            return;
          }

          try {
            const parsed = JSON.parse(stdout.trim() || '{}');

            resolve({
              lyrics: typeof parsed.lyrics === 'string' ? parsed.lyrics : '',
              lines: Array.isArray(parsed.lines) ? parsed.lines : [],
            });
          } catch (error) {
            reject(new Error('Unable to parse YT Music lyrics response'));
          }
        });

        child.on('error', (error) => reject(error));
      }).catch(reject);
    });
  }

  function mapYtMusicTracks(results) {
    return results.map((item) => ({
      id: item.videoId || item.id,
      title: item.title,
      artist: item.artist || 'Unknown artist',
      duration: item.duration || '0:00',
      thumbnail: item.thumbnail || '',
      thumbnailMedium: item.thumbnailMedium || item.thumbnail || '',
      thumbnailLarge: item.thumbnailLarge || item.thumbnail || '',
      thumbnailVariants: Array.isArray(item.thumbnailVariants) ? item.thumbnailVariants : [],
      videoId: item.videoId || item.id,
      source: 'youtube-music',
      author: item.artist || 'Unknown artist',
      url: item.url || `https://music.youtube.com/watch?v=${item.videoId || item.id}`,
      lyrics: item.lyrics || '',
    }));
  }

  async function getTrackRadio(videoId, requestId = '') {
    return mapYtMusicTracks(await spawnYtMusicSearch([`--radio=${videoId}`], requestId));
  }

  async function searchYoutube(query, source = 'youtube-music', requestId = '') {
    const term = formatQuery(query, source);
    if (!term) return [];

    if (source === 'youtube-music') {
      return mapYtMusicTracks(await spawnYtMusicSearch(['--', term], requestId));
    }

    const result = await ytSearch(term);
    return (result?.videos || []).slice(0, 25).map((video) => ({
        id: video.videoId,
        title: video.title,
        artist: video.author?.name || 'Unknown artist',
        duration: video.timestamp || '0:00',
        thumbnail: video.thumbnail,
        thumbnailMedium: video.thumbnail,
        thumbnailLarge: video.thumbnail,
        thumbnailVariants: [],
        videoId: video.videoId,
        source: source,
        author: video.author?.name || 'Unknown artist',
        url: video.url,
    }));
  }

  async function getLyricsFromVideo(videoId, source = 'youtube-music', requestId = '') {
    if (!videoId || source !== 'youtube-music') return { lyrics: '', lines: [] };
    return spawnYtMusicLyrics(videoId, requestId);
  }

  function cancelRequest(requestId) {
    let cancelled = false;
    const processes = activePythonProcesses.get(requestId);
    if (processes) {
      for (const child of processes) {
        child.kill('SIGTERM');
        cancelled = true;
      }
      activePythonProcesses.delete(requestId);
    }
    return cancelled;
  }
  return { searchYoutube, getTrackRadio, getLyricsFromVideo, cancelRequest };
}

module.exports = { createYoutubeMetadataService };
