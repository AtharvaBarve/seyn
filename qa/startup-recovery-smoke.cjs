// Run against a temporary profile without any network requests.
const { app, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'seyn-startup-'));
app.setPath('userData', profile);
let failLibrary;
let libraryCalls = 0;
const fixture = { id: 'local-fixture', title: 'Recovered track', source: 'local' };
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel, listener) => {
  if (channel === 'get-local-songs') {
    return handle(channel, () => {
      libraryCalls++;
      if (libraryCalls === 1) return new Promise((resolve, reject) => { failLibrary = reject; });
      return [fixture];
    });
  }
  if (channel === 'search-youtube') return handle(channel, () => ({ ok: true, value: [] }));
  return handle(channel, listener);
};

const deadline = setTimeout(() => { console.error('Startup smoke timed out'); app.exit(1); }, 30_000);
app.once('browser-window-created', (_, win) => {
  const js = expression => win.webContents.executeJavaScript(expression, true);
  async function until(expression) {
    for (let i = 0; i < 200; i++) {
      if (await js(expression)) return;
      await wait(25);
    }
    throw new Error(`Timed out waiting for ${expression}`);
  }
  async function click(selector) {
    const query = `document.querySelector(${JSON.stringify(selector)})`;
    await until(`!!${query}`);
    await js(`${query}.click()`);
  }
  win.webContents.once('did-finish-load', async () => {
    try {
      await until('!!document.querySelector(".home-view")');
      assert.equal(libraryCalls, 1);
      await click('.nav-item[data-route="library"]');
      await until('!!document.querySelector(".loading[role=status]")');
      await click('.nav-item[data-route="settings"]');
      await until('!!document.querySelector(".settings-list")');
      failLibrary(new Error('Simulated library failure'));
      await click('.nav-item[data-route="library"]');
      await until('!!document.querySelector("[data-retry-library]")');
      assert.match(await js('document.querySelector(".error-state").textContent'), /Could not load your library/);
      await click('[data-retry-library]');
      await until('document.querySelector(".track-row")?.textContent.includes("Recovered track")');
      assert.equal(libraryCalls, 2);
      await click('.nav-item[data-route="search"]');
      await until('!!document.querySelector(".search-view")');
      await click('#playerQueue');
      await until('!!document.querySelector(".panel-tab[data-panel=queue].active")');
      await click('[data-panel=lyrics]');
      await until('!!document.querySelector(".panel-tab[data-panel=lyrics].active")');
      console.log('Startup recovery smoke passed');
      clearTimeout(deadline);
      app.quit();
    } catch (error) {
      console.error(error);
      clearTimeout(deadline);
      app.exit(1);
    }
  });
});
app.once('quit', () => fs.rmSync(profile, { recursive: true, force: true }));
require('../main.js');
