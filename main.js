const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('path');
const { pathToFileURL } = require('node:url');
const { registerWindowControls } = require('./src/main/ipc/windowControls');
const { searchYoutube, getLyricsFromVideo, resolvePlaybackSource, downloadAudio, cancelDownload, cancelRequest, getActiveCachePaths, CACHE_DIR, audioPathById, thumbPathById } = require('./src/main/services/youtubeService');
const { scanMusicFolder } = require('./src/main/services/libraryService');
const { createSettingsService } = require('./src/main/services/settingsService');
const { createCacheService } = require('./src/main/services/cacheService');
const { createMetadataService } = require('./src/main/services/metadataService');
const { registerIpcHandlers } = require('./src/main/ipc/registerIpcHandlers');

let mainWindow;
const entryPage = path.join(__dirname, 'index.html');
const customTitleBar = process.platform === 'linux' && !app.commandLine.hasSwitch('seyn-native-title-bar');

if (process.platform === 'linux' && process.getuid && process.getuid() === 0) {
  console.error('Seyn cannot run as root on Linux. Launch Seyn as a normal user to keep Chromium sandboxing enabled.');
  app.quit();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 640,
    minHeight: 540,
    ...(customTitleBar ? { titleBarStyle: 'hidden' } : {}),
    backgroundColor: '#000000',
    icon: path.join(__dirname, 'assets', 'seyn-logo.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  if (customTitleBar) {
    const win = mainWindow;
    const publish = () => {
      if (!win.isDestroyed()) win.webContents.send('window-controls:state', win.isMaximized());
    };
    win.on('maximize', publish);
    win.on('unmaximize', publish);
  }
  mainWindow.loadFile(entryPage);
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  registerWindowControls(ipcMain, () => customTitleBar ? mainWindow : null, pathToFileURL(entryPage).href);
  createWindow();
  const configuredCacheLimit = Number(process.env.SEYN_CACHE_MAX_BYTES);
  const cache = createCacheService(CACHE_DIR, {
    maxBytes: Number.isFinite(configuredCacheLimit) && configuredCacheLimit >= 0
      ? configuredCacheLimit
      : undefined,
  });
  const metadata = createMetadataService({
    cancelRequest,
    emitMetric: (metric) => console.info('[seyn-performance]', JSON.stringify({ timestamp: new Date().toISOString(), ...metric })),
  });
  registerIpcHandlers({
    ipcMain,
    windowProvider: () => mainWindow,
    settings: createSettingsService(
      path.join(app.getPath('userData'), 'settings.json'),
      path.join(app.getPath('userData'), 'vitune-settings.json'),
    ),
    cache,
    metadata,
    library: { scanMusicFolder },
    media: { searchYoutube, getLyricsFromVideo, resolvePlaybackSource, downloadAudio, cancelDownload, cancelRequest, getActiveCachePaths, audioPathById, thumbPathById },
  });
  // Remove only abandoned provider temporary files. The cache service knows
  // the application-owned filename pattern and leaves active paths alone.
  setImmediate(() => {
    const cleanup = cache.cleanupTemporaryFiles?.();
    if (cleanup?.removed) console.info('[seyn-cache] stale temporary files removed', cleanup);
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
