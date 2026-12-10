const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  searchYouTube: (query, source = 'youtube-music', requestId = '', category = 'search') => ipcRenderer.invoke('search-youtube', query, source, requestId, category),
  getLyrics: (videoId, source = 'youtube-music', requestId = '') => ipcRenderer.invoke('get-lyrics', videoId, source, requestId),
  downloadAudio: (video) => ipcRenderer.invoke('download-audio', video),
  resolvePlaybackSource: (video) => ipcRenderer.invoke('resolve-playback-source', video),
  cancelDownload: (requestId) => ipcRenderer.invoke('cancel-download', requestId),
  cancelRequest: (requestId) => ipcRenderer.invoke('cancel-request', requestId),
  emitPerformanceMetric: (metric) => ipcRenderer.send('renderer-performance', metric),
  getLocalSongs: () => ipcRenderer.invoke('get-local-songs'),
  browseMusicFolder: () => ipcRenderer.invoke('browse-music-folder'),
  clearCache: (protectedVideoIds = []) => ipcRenderer.invoke('clear-cache', protectedVideoIds),
  getCacheFiles: () => ipcRenderer.invoke('get-cache-files'),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  setSettings: (settings) => ipcRenderer.invoke('set-settings', settings),
});
