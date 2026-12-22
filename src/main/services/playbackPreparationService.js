const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks');
const { resolveExecutable } = require('./runtimeService');
const { createProviderRegistry } = require('../providers/providerRegistry');
const { createProviderHealthService } = require('../providers/providerHealthService');
const { createYtdlProvider } = require('../providers/ytdlProvider');
const { createYtDlpProvider } = require('../providers/ytdlpProvider');
const { validatePlaybackSource } = require('../providers/playbackSourceValidation');
const { getValidCachedAudioPath } = require('./audioCacheValidation');
const { createInFlightRequestStore } = require('./inFlightRequestStore');

const PLAYBACK_DEADLINE_MS = 25_000;

function createPlaybackPreparationService({ CACHE_DIR, emitPerformanceMetric }) {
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

  function ensureCacheDir() {
    if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
    return CACHE_DIR;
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
  function cancelRequest(requestId) {
    const downloadCancelled = cancelDownload(requestId);
    const sourceCancelled = activePlaybackSources.cancel(requestId);
    return downloadCancelled || sourceCancelled;
  }

  return { ensureCacheDir, resolvePlaybackSource, downloadAudio, cancelDownload, cancelRequest,
    getActiveCachePaths, cachedAudioPath, thumbPathById, audioPathById, CACHE_DIR };
}

module.exports = { createPlaybackPreparationService };
