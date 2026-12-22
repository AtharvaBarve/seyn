const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('seynWindow', {
  state: () => ipcRenderer.invoke('window-controls:action', 'state'),
  minimize: () => ipcRenderer.invoke('window-controls:action', 'minimize'),
  toggleMaximize: () => ipcRenderer.invoke('window-controls:action', 'toggle-maximize'),
  close: () => ipcRenderer.invoke('window-controls:action', 'close'),
  onMaximized: (callback) => {
    const listener = (_, maximized) => callback(maximized);
    ipcRenderer.on('window-controls:state', listener);
    return () => ipcRenderer.removeListener('window-controls:state', listener);
  },
});

contextBridge.exposeInMainWorld('electronAPI', {
  searchYouTube: (query, source = 'youtube-music', requestId = '', category = 'search', detailed = false) => ipcRenderer.invoke('search-youtube', query, source, requestId, category, detailed),
  getTrackRadio: (videoId, requestId) => ipcRenderer.invoke('get-track-radio', videoId, requestId),
  getLyrics: (videoId, source = 'youtube-music', requestId = '', detailed = false) => ipcRenderer.invoke('get-lyrics', videoId, source, requestId, detailed),
  setCurrentVideoId: (id = '') => ipcRenderer.invoke('set-current-video-id', id),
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
