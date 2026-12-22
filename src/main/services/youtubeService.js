const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { performance } = require('perf_hooks');
const ytSearch = require('yt-search');
const { CACHE_DIR_NAME } = require('../../shared/constants');
const { resolveExecutable } = require('./runtimeService');
const { createProviderRegistry } = require('../providers/providerRegistry');
const { createProviderHealthService } = require('../providers/providerHealthService');
const { createYtdlProvider } = require('../providers/ytdlProvider');
const { createYtDlpProvider } = require('../providers/ytdlpProvider');
const { validatePlaybackSource } = require('../providers/playbackSourceValidation');
const { getValidCachedAudioPath } = require('./audioCacheValidation');
const { createInFlightRequestStore } = require('./inFlightRequestStore');

const CACHE_DIR = path.join(app.getPath('userData'), CACHE_DIR_NAME);
const PLAYBACK_DEADLINE_MS = 25_000;

const PYTHON_RUNTIME_DIR = path.join(
  app.isPackaged
    ? process.resourcesPath
    : path.join(__dirname, '..', '..', '..'),
  'python-runtime'
);

function emitPerformanceMetric(metric) {
  console.info('[seyn-performance]', JSON.stringify({
    timestamp: new Date().toISOString(),
    ...metric,
  }));
}

function redactErrorMessage(message) {
  return String(message || '').replace(/https?:\/\/[^\s)]+/gi, '[redacted-url]');
}

const providerHealth = createProviderHealthService();
const providerRegistry = createProviderRegistry({
  providers: [
    createYtdlProvider({ resolveExecutable, emitMetric: emitPerformanceMetric }),
    createYtDlpProvider({ resolveExecutable, emitMetric: emitPerformanceMetric }),
  ],
  health: providerHealth,
  timeoutMs: 20_000,
  onMetric: emitPerformanceMetric,
});

const activeDownloads = new Map();
const activePlaybackSources = createInFlightRequestStore({
  onMetric: ({ key, phase }) => emitPerformanceMetric({
    operation: 'media-source-resolution',
    phase,
    videoId: key,
  }),
});
const requestEntries = new Map();
const activePythonProcesses = new Map();

function ensureCacheDir() {
  if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
  return CACHE_DIR;
}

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

function audioPathById(videoId) {
  ensureCacheDir();
  return path.join(CACHE_DIR, `${videoId}.mp3`);
}

function cachedAudioPath(videoId) {
  return getValidCachedAudioPath(videoId, CACHE_DIR, { removeInvalid: true });
}

function thumbPathById(videoId) {
  ensureCacheDir();
  return path.join(CACHE_DIR, `${videoId}.jpg`);
}

function playbackDeadline(video) {
  const supplied = Number(video?.deadlineAt);
  const now = Date.now();
  if (video?.deadlineAt != null && Number.isFinite(supplied)) return Math.min(supplied, now + PLAYBACK_DEADLINE_MS);
  return now + PLAYBACK_DEADLINE_MS;
}

function downloadThumbnail(url, outputPath) {
  return new Promise((resolve) => {
    if (!url) return resolve();
    const https = require('https');
    const file = fs.createWriteStream(outputPath);
    https.get(url, (response) => {
      if (response.statusCode < 200 || response.statusCode >= 300) {
        response.resume();
        file.destroy();
        try { fs.unlinkSync(outputPath); } catch (error) { /* best effort */ }
        return resolve();
      }
      response.pipe(file);
      file.on('finish', () => file.close(resolve));
    }).on('error', () => {
      file.destroy();
      try { fs.unlinkSync(outputPath); } catch (error) { /* best effort */ }
      resolve();
    });
  });
}

function createDownloadEntry(video, filePath) {
  const controller = new AbortController();
  const request = {
    requestId: video.requestId || `media-${video.videoId}-${Date.now()}`,
    videoId: video.videoId,
    videoUrl: `https://www.youtube.com/watch?v=${video.videoId}`,
    filePath,
    deadlineAt: playbackDeadline(video),
    signal: controller.signal,
  };
  const entry = {
    videoId: video.videoId,
    filePath,
    controller,
    consumers: new Set(),
    settled: false,
    promise: null,
  };

  entry.promise = providerRegistry.prepare(request)
    .then((preparedPath) => {
      if (video.thumbnail) {
        void downloadThumbnail(video.thumbnail, thumbPathById(video.videoId));
      }
      emitPerformanceMetric({
        requestId: request.requestId,
        operation: 'media-preparation',
        phase: 'completed',
        videoId: video.videoId,
        source: 'provider',
      });
      return preparedPath;
    })
    .catch((error) => {
      console.error('[media-preparation]', {
        videoId: video.videoId,
        code: error.code || 'unknown',
        providerId: error.providerId || '',
        message: redactErrorMessage(error.message || String(error)),
        causes: Array.isArray(error.cause)
          ? error.cause.map((cause) => ({ providerId: cause.providerId, code: cause.code, message: redactErrorMessage(cause.message) }))
          : undefined,
      });
      emitPerformanceMetric({
        requestId: request.requestId,
        operation: 'media-preparation',
        phase: 'error',
        videoId: video.videoId,
        errorCode: error.code || 'unknown',
      });
      throw error;
    })
    .finally(() => {
      entry.settled = true;
      if (activeDownloads.get(video.videoId) === entry) activeDownloads.delete(video.videoId);
    });

  return entry;
}

function cancelDownload(requestId) {
  const entry = requestEntries.get(requestId);
  if (!entry) return false;
  requestEntries.delete(requestId);
  entry.consumers.delete(requestId);
  if (!entry.settled && entry.consumers.size === 0) {
    if (activeDownloads.get(entry.videoId) === entry) activeDownloads.delete(entry.videoId);
    entry.controller.abort();
  }
  emitPerformanceMetric({ requestId, operation: 'media-preparation', phase: 'cancelled' });
  return true;
}

function cancelRequest(requestId) {
  const downloadCancelled = cancelDownload(requestId);
  const sourceCancelled = activePlaybackSources.cancel(requestId);
  let cancelled = downloadCancelled || sourceCancelled;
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

function resolvePlaybackSource(video) {
  if (!video?.videoId) return null;
  const requestId = video.requestId || `source-${video.videoId}-${Date.now()}`;
  const cacheStartedAt = performance.now();
  const cachedPath = cachedAudioPath(video.videoId);
  emitPerformanceMetric({
    requestId,
    operation: 'cache-lookup',
    phase: cachedPath ? 'hit' : 'miss',
    videoId: video.videoId,
    durationMs: performance.now() - cacheStartedAt,
  });
  if (cachedPath) {
    emitPerformanceMetric({
      requestId,
      operation: 'media-source-resolution',
      phase: 'cache-hit',
      videoId: video.videoId,
    });
    return { type: 'cache-file', path: cachedPath, videoId: video.videoId };
  }
  return activePlaybackSources.acquire(video.videoId, requestId, ({ setAbort }) => {
    const controller = new AbortController();
    setAbort(() => controller.abort());
    const request = {
      requestId,
      videoId: video.videoId,
      videoUrl: `https://www.youtube.com/watch?v=${video.videoId}`,
      deadlineAt: playbackDeadline(video),
      signal: controller.signal,
    };
    return providerRegistry.resolveSource(request)
      .then((source) => {
        // The registry returns the provider id with the source; validate the
        // origin again at the process boundary before exposing it to Chromium.
        const validatedSource = validatePlaybackSource(source, { directStream: source.providerId === 'ytdl' });
        emitPerformanceMetric({
          requestId,
          operation: 'media-source-resolution',
          phase: 'completed',
          videoId: video.videoId,
          sourceType: validatedSource.type,
        });
        return validatedSource;
      })
      .catch((error) => {
        if (error?.code !== 'cancelled') {
          console.warn('[media-source-resolution]', {
            videoId: video.videoId,
            code: error?.code || 'unknown',
            message: redactErrorMessage(error?.message || String(error)),
          });
        }
        emitPerformanceMetric({
          requestId,
          operation: 'media-source-resolution',
          phase: error?.code === 'cancelled' ? 'cancelled' : 'error',
          videoId: video.videoId,
          errorCode: error?.code || 'unknown',
        });
        if (error?.code === 'cancelled') throw error;
        return null;
      });
  });
}

function downloadAudio(video) {
  if (!video || !video.videoId) return null;
  const requestId = video.requestId || '';
  const preparationStartedAt = performance.now();
  const cacheLookupStartedAt = performance.now();
  const filePath = audioPathById(video.videoId);
  const cachedPath = cachedAudioPath(video.videoId);
  emitPerformanceMetric({
    requestId,
    operation: 'cache-lookup',
    phase: cachedPath ? 'hit' : 'miss',
    videoId: video.videoId,
    durationMs: performance.now() - cacheLookupStartedAt,
  });
  if (cachedPath) {
    emitPerformanceMetric({
      requestId,
      operation: 'media-preparation',
      phase: 'completed',
      videoId: video.videoId,
      source: 'cache',
      durationMs: performance.now() - preparationStartedAt,
    });
    return cachedPath;
  }

  const consumerId = requestId || `consumer-${video.videoId}-${Date.now()}-${Math.random()}`;
  let entry = activeDownloads.get(video.videoId);
  if (!entry) {
    entry = createDownloadEntry(video, filePath);
    activeDownloads.set(video.videoId, entry);
  }
  entry.consumers.add(consumerId);
  requestEntries.set(consumerId, entry);
  return entry.promise.finally(() => {
    if (requestEntries.get(consumerId) === entry) requestEntries.delete(consumerId);
    entry.consumers.delete(consumerId);
  });
}

function getActiveCachePaths() {
  const protectedPaths = [];
  for (const entry of activeDownloads.values()) {
    if (entry.filePath) protectedPaths.push(entry.filePath);
    const baseName = entry.filePath ? path.basename(entry.filePath) : '';
    if (!baseName || !fs.existsSync(CACHE_DIR)) continue;
    try {
      for (const name of fs.readdirSync(CACHE_DIR)) {
        if (name.startsWith(`${baseName}.`) && /\.part(?:\.mp3)?$/.test(name)) {
          protectedPaths.push(path.join(CACHE_DIR, name));
        }
      }
    } catch (error) {
      // Cache protection is best effort; the active final path remains known.
    }
  }
  return protectedPaths;
}

module.exports = {
  ensureCacheDir,
  searchYoutube,
  getTrackRadio,
  getLyricsFromVideo,
  resolvePlaybackSource,
  downloadAudio,
  cancelDownload,
  cancelRequest,
  getActiveCachePaths,
  cachedAudioPath,
  CACHE_DIR,
  thumbPathById,
  audioPathById,
};
