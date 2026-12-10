const fs = require('fs');
const { dialog } = require('electron');
const { isSafeVideoId, normalizeRequestId, normalizeSearchSource } = require('../../shared/validation');

function registerIpcHandlers({ ipcMain, windowProvider, settings, cache, library, media }) {
  ipcMain.on?.('renderer-performance', (event, metric) => {
    if (!metric || typeof metric !== 'object') return;
    const allowed = [
      'requestId', 'operation', 'phase', 'source', 'playbackSource',
      'durationMs', 'positionSeconds', 'attempt', 'errorCode', 'transitionLatencyMs',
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
    if (canceled || !filePaths[0]) return [];
    const folder = filePaths[0];
    const songs = library.scanMusicFolder(folder);
    settings.update({ musicFolder: folder });
    return songs;
  });

  ipcMain.handle('get-local-songs', () => {
    const folder = settings.read().musicFolder;
    return folder && fs.existsSync(folder) ? library.scanMusicFolder(folder) : [];
  });

  ipcMain.handle('search-youtube', async (_, query, source, requestId) => {
    if (typeof query !== 'string' || query.trim().length > 200) return [];
    return media.searchYoutube(query, normalizeSearchSource(source), normalizeRequestId(requestId));
  });

  ipcMain.handle('get-lyrics', async (_, videoId, source, requestId) => {
    if (!isSafeVideoId(videoId)) return { lyrics: '', lines: [] };
    return media.getLyricsFromVideo(
      videoId,
      normalizeSearchSource(source),
      normalizeRequestId(requestId),
    );
  });

  ipcMain.handle('download-audio', async (_, video) => {
    if (!video || !isSafeVideoId(video.videoId)) return null;
    return media.downloadAudio({
      videoId: video.videoId,
      thumbnail: typeof video.thumbnail === 'string' ? video.thumbnail : '',
      requestId: normalizeRequestId(video.requestId),
    });
  });

  ipcMain.handle('resolve-playback-source', async (_, video) => {
    if (!video || !isSafeVideoId(video.videoId)) return null;
    return media.resolvePlaybackSource?.({
      videoId: video.videoId,
      requestId: normalizeRequestId(video.requestId),
    }) || null;
  });

  ipcMain.handle('cancel-download', (_, requestId) => (
    Boolean(media.cancelDownload?.(normalizeRequestId(requestId)))
  ));

  ipcMain.handle('cancel-request', (_, requestId) => (
    Boolean(media.cancelRequest?.(normalizeRequestId(requestId)))
  ));

  ipcMain.handle('clear-cache', (_, protectedVideoIds = []) => {
    const savedSettings = settings.read();
    const savedSongIds = [
      ...(Array.isArray(savedSettings.likedSongs) ? savedSettings.likedSongs : []),
      ...(Array.isArray(savedSettings.playlists)
        ? savedSettings.playlists.flatMap((playlist) => playlist?.songs || [])
        : []),
    ].map((song) => song?.videoId);
    const ids = [...new Set([
      ...(Array.isArray(protectedVideoIds) ? protectedVideoIds : []),
      ...savedSongIds,
    ].filter(isSafeVideoId))];
    const protectedPaths = ids.flatMap((videoId) => [
      media.audioPathById(videoId),
      media.thumbPathById(videoId),
    ]);
    return cache.clear(protectedPaths);
  });

  ipcMain.handle('get-cache-files', () => cache.listFiles());
}

module.exports = { registerIpcHandlers };
