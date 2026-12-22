const fs = require('fs');
const { dialog } = require('electron');
const { isSafeVideoId, normalizeRequestId, normalizeSearchSource } = require('../../shared/validation');
const { lyricsCacheKey, searchCacheKey } = require('../services/metadataService');

function registerIpcHandlers({ ipcMain, windowProvider, settings, cache, library, media, metadata }) {
  const isCancellation = (error) => error?.code === 'cancelled' || error?.name === 'AbortError';
  ipcMain.on?.('renderer-performance', (event, metric) => {
    if (!metric || typeof metric !== 'object') return;
    const allowed = [
      'requestId', 'operation', 'phase', 'source', 'playbackSource',
      'category', 'durationMs', 'positionSeconds', 'attempt', 'errorCode',
      'resultCount', 'requestCount', 'transitionLatencyMs',
    ];
    const sanitized = Object.fromEntries(allowed
      .filter((key) => metric[key] !== undefined && (typeof metric[key] === 'string' || typeof metric[key] === 'number'))
      .map((key) => [key, typeof metric[key] === 'string' ? metric[key].slice(0, 128) : metric[key]]));
    console.info('[seyn-performance]', JSON.stringify({
      timestamp: new Date().toISOString(),
      renderer: true,
      ...sanitized,
    }));
  });

  ipcMain.handle('get-settings', () => settings.read());

  ipcMain.handle('set-settings', (_, patch) => settings.update(patch));

  ipcMain.handle('browse-music-folder', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(windowProvider(), {
      properties: ['openDirectory'],
      title: 'Select music folder',
    });
    if (canceled || !filePaths[0]) return null;
    const folder = filePaths[0];
    const songs = library.scanMusicFolder(folder);
    settings.update({ musicFolder: folder });
    return songs;
  });

  ipcMain.handle('get-local-songs', () => {
    const folder = settings.read().musicFolder;
    return folder && fs.existsSync(folder) ? library.scanMusicFolder(folder) : [];
  });

  async function metadataResult(detailed, fallback, options) {
    try {
      const value = await (metadata ? metadata.request(options) : options.execute(options.requestId));
      return detailed === true ? { ok: true, value } : value;
    } catch (error) {
      if (detailed !== true) return fallback;
      let code = 'provider';
      if (isCancellation(error) || error?.code === 'ABORT_ERR') code = 'cancelled';
      else if (['timeout', 'ETIMEDOUT', 'ESOCKETTIMEDOUT'].includes(error?.code) || error?.name === 'TimeoutError') code = 'timeout';
      else if (['network', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'ECONNRESET', 'ECONNREFUSED', 'EHOSTUNREACH'].includes(error?.code)) code = 'network';
      return { ok: false, code };
    }
  }

  ipcMain.handle('search-youtube', (_, query, source, requestId, category = 'search', detailed) => {
    if (typeof query !== 'string' || query.trim().length > 200) {
      return detailed === true ? { ok: false, code: 'invalid' } : [];
    }
    const normalizedSource = normalizeSearchSource(source);
    const normalizedCategory = ['search', 'similar', 'recommendations'].includes(category) ? category : 'search';
    return metadataResult(detailed, [], {
      category: normalizedCategory,
      key: searchCacheKey(query, normalizedSource, normalizedCategory),
      requestId: normalizeRequestId(requestId),
      execute: id => media.searchYoutube(query, normalizedSource, id),
    });
  });

  ipcMain.handle('get-track-radio', (_, videoId, requestId) => {
    if (!isSafeVideoId(videoId)) return { ok: false, code: 'invalid' };
    return metadataResult(true, [], {
      category: 'recommendations',
      key: `radio|youtube-music|${videoId}`,
      requestId: normalizeRequestId(requestId),
      execute: id => media.getTrackRadio(videoId, id),
    });
  });

  ipcMain.handle('get-lyrics', (_, videoId, source, requestId, detailed) => {
    const empty = { lyrics: '', lines: [] };
    if (!isSafeVideoId(videoId)) return detailed === true ? { ok: false, code: 'invalid' } : empty;
    const normalizedSource = normalizeSearchSource(source);
    return metadataResult(detailed, empty, {
      category: 'lyrics',
      key: lyricsCacheKey(videoId, normalizedSource),
      requestId: normalizeRequestId(requestId),
      execute: id => media.getLyricsFromVideo(videoId, normalizedSource, id),
    });
  });

  ipcMain.handle('download-audio', async (_, video) => {
    if (!video || !isSafeVideoId(video.videoId)) return null;
    let result;
    try {
      result = await media.downloadAudio({
        videoId: video.videoId,
        thumbnail: typeof video.thumbnail === 'string' ? video.thumbnail : '',
        requestId: normalizeRequestId(video.requestId),
        deadlineAt: Number.isFinite(Number(video.deadlineAt)) ? Number(video.deadlineAt) : undefined,
      });
    } catch (error) {
      if (isCancellation(error)) return null;
      throw error;
    }
    const eviction = cache.enforceLimit?.(protectedCachePaths([video.videoId]));
    if (eviction?.overLimit) {
      console.warn('[seyn-cache] protected cache content exceeds configured limit', {
        totalBytes: eviction.totalBytes,
        limitBytes: eviction.limitBytes,
      });
    }
    return result;
  });

  ipcMain.handle('resolve-playback-source', async (_, video) => {
    if (!video || !isSafeVideoId(video.videoId)) return null;
    try {
      return await media.resolvePlaybackSource?.({
        videoId: video.videoId,
        requestId: normalizeRequestId(video.requestId),
        deadlineAt: Number.isFinite(Number(video.deadlineAt)) ? Number(video.deadlineAt) : undefined,
      }) || null;
    } catch (error) {
      if (isCancellation(error)) return null;
      throw error;
    }
  });

  ipcMain.handle('cancel-download', (_, requestId) => (
    Boolean(media.cancelDownload?.(normalizeRequestId(requestId)))
  ));

  ipcMain.handle('cancel-request', (_, requestId) => (
    Boolean(
      metadata?.cancel(normalizeRequestId(requestId))
      || media.cancelRequest?.(normalizeRequestId(requestId)),
    )
  ));

  let currentVideoId = '';
  ipcMain.handle('set-current-video-id', (_, id) => {
    if (id !== '' && !isSafeVideoId(id)) return false;
    currentVideoId = id;
    return true;
  });

  function protectedCachePaths(protectedVideoIds = []) {
    const savedSettings = settings.read();
    const savedSongIds = [
      ...(Array.isArray(savedSettings.likedSongs) ? savedSettings.likedSongs : []),
      ...(Array.isArray(savedSettings.playlists)
        ? savedSettings.playlists.flatMap((playlist) => playlist?.songs || [])
        : []),
    ].map((song) => song?.videoId);
    const ids = [...new Set([
      ...(Array.isArray(protectedVideoIds) ? protectedVideoIds : []),
      currentVideoId,
      ...savedSongIds,
    ].filter(isSafeVideoId))];
    const protectedPaths = ids.flatMap((videoId) => [
      media.audioPathById(videoId),
      media.thumbPathById(videoId),
    ]).concat(media.getActiveCachePaths?.() || []);
    return protectedPaths;
  }

  ipcMain.handle('clear-cache', (_, ids) => cache.clear(protectedCachePaths(ids)));

  ipcMain.handle('get-cache-files', () => cache.listFiles());
}

module.exports = { registerIpcHandlers };
