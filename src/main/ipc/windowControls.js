function registerWindowControls(ipcMain, getWindow, entryUrl) {
  ipcMain.handle('window-controls:action', (event, action) => {
    const win = getWindow();
    if (!win || win.isDestroyed() || event.sender !== win.webContents ||
        event.senderFrame !== win.webContents.mainFrame || event.senderFrame?.url !== entryUrl) return null;

    switch (action) {
      case 'state': return win.isMaximized();
      case 'minimize': win.minimize(); break;
      case 'toggle-maximize':
        if (!win.isFullScreen()) {
          if (win.isMaximized()) win.unmaximize();
          else if (win.isMaximizable()) win.maximize();
        }
        break;
      case 'close': win.close(); break;
    }
    return null;
  });
}

module.exports = { registerWindowControls };
