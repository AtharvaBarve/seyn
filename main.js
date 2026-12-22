const { app, BrowserWindow, dialog, ipcMain, Menu } = require('electron');
const path = require('path');
const { pathToFileURL } = require('node:url');
const { registerWindowControls } = require('./src/main/ipc/windowControls');
const { searchYoutube, getTrackRadio, getLyricsFromVideo, resolvePlaybackSource, downloadAudio, cancelDownload, cancelRequest, getActiveCachePaths, CACHE_DIR, audioPathById, thumbPathById } = require('./src/main/services/youtubeService');
const { scanMusicFolder } = require('./src/main/services/libraryService');
const { createProfileService } = require('./src/main/services/profileService');
const { createCacheService } = require('./src/main/services/cacheService');
const { createMetadataService } = require('./src/main/services/metadataService');
const { registerIpcHandlers } = require('./src/main/ipc/registerIpcHandlers');

let mainWindow;
const entryUrl = pathToFileURL(path.join(__dirname, 'index.html'));
if (app.commandLine.hasSwitch('seyn-calendar-preview')) entryUrl.searchParams.set('preview', 'calendar');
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
  mainWindow.loadURL(entryUrl.href);
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  registerWindowControls(ipcMain, () => customTitleBar ? mainWindow : null, entryUrl.href);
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
  const reportedSettingsProblems = new Set();
  const settings = createProfileService(app.getPath('userData'), {
    onProblem(problem, error) {
      if (reportedSettingsProblems.has(problem)) return;
      reportedSettingsProblems.add(problem);
      if (error) console.warn('[profile] storage problem', error);
      const unreadable = problem === 'unreadable';
      void dialog.showMessageBox(mainWindow, {
        type: 'warning',
        title: 'Seyn settings',
        message: unreadable ? 'Seyn could not recover your settings' : 'Seyn could not update its settings backup',
        detail: unreadable
          ? `Seyn is using temporary defaults and will leave your files untouched. To recover your data, restore a valid seyn.sqlite or move it aside to import a valid settings.json in ${app.getPath('userData')} and restart Seyn.`
          : 'Your current settings are available. Check that the settings folder is writable and has free space.',
      }).catch((dialogError) => console.warn('[settings] warning dialog failed', dialogError));
    },
  });
  app.once('will-quit', () => settings.close());
  registerIpcHandlers({
    ipcMain,
    windowProvider: () => mainWindow,
    settings,
    cache,
    metadata,
    library: { scanMusicFolder },
    media: { searchYoutube, getTrackRadio, getLyricsFromVideo, resolvePlaybackSource, downloadAudio, cancelDownload, cancelRequest, getActiveCachePaths, audioPathById, thumbPathById },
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
