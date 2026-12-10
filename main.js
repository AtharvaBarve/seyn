const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('path');
const { searchYoutube, getLyricsFromVideo, resolvePlaybackSource, downloadAudio, cancelDownload, cancelRequest, CACHE_DIR, audioPathById, thumbPathById } = require('./src/main/services/youtubeService');
const { scanMusicFolder } = require('./src/main/services/libraryService');
const { createSettingsService } = require('./src/main/services/settingsService');
const { createCacheService } = require('./src/main/services/cacheService');
const { registerIpcHandlers } = require('./src/main/ipc/registerIpcHandlers');

let mainWindow;

if (process.platform === 'linux' && process.getuid && process.getuid() === 0) {
  app.commandLine.appendSwitch('no-sandbox');
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#000000',
    icon: path.join(__dirname, 'assets', 'seyn-logo.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
  registerIpcHandlers({
    ipcMain,
    windowProvider: () => mainWindow,
    settings: createSettingsService(
      path.join(app.getPath('userData'), 'settings.json'),
      path.join(app.getPath('userData'), 'vitune-settings.json'),
    ),
    cache: createCacheService(CACHE_DIR),
    library: { scanMusicFolder },
    media: { searchYoutube, getLyricsFromVideo, resolvePlaybackSource, downloadAudio, cancelDownload, cancelRequest, audioPathById, thumbPathById },
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
