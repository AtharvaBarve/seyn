// Run with Electron, a fixture directory and an output directory.
const { app, dialog, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');

const [fixtures, output] = process.argv.slice(2);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'seyn-settings-'));
const settingsPath = path.join(profile, 'settings.json');
const cache = path.join(profile, 'cache');
app.setPath('userData', profile);
fs.mkdirSync(cache);
fs.copyFileSync(path.join(fixtures, 'Alpha.mp3'), path.join(cache, 'audit000001.mp3'));
fs.writeFileSync(settingsPath, JSON.stringify({ musicFolder: fixtures, volume: 0.05,
  liked: ['old'], likedSongs: [{ id: 'old', title: 'Old track' }],
  playlists: [{ id: 'keep', name: 'Keep', songs: [] }],
  history: [{ id: 'old', title: 'Old track' }], playCounts: { old: 1 } }));
fs.mkdirSync(output, { recursive: true });

let folderChoice = { canceled: true, filePaths: [] };
dialog.showOpenDialog = async () => folderChoice;
let failNextSave = false;
let metadataCalls = 0;
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel, listener) => handle(channel, channel === 'set-settings' ? (...args) => {
  if (failNextSave) {
    failNextSave = false;
    throw new Error('Simulated profile write failure');
  }
  return listener(...args);
} : channel === 'search-youtube' ? () => {
  metadataCalls++;
  return { ok: true, value: [] };
} : listener);
const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

app.once('browser-window-created', (_, win) => {
  const web = win.webContents;
  const js = expression => web.executeJavaScript(expression, true);
  const click = selector => js(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const route = name => click(`.nav-item[data-route="${name}"]`);
  const selectStyle = style => js(`appearanceStyleSelect.value = ${JSON.stringify(style)};
    appearanceStyleSelect.dispatchEvent(new Event('change', { bubbles: true }))`);
  const media = () => js(`({time: player.currentTime, paused: player.paused, source: player.currentSrc,
    same: player === window.audioBefore, pauses: window.pauses})`);
  const saved = () => require('./read-profile.cjs')(profile);
  async function until(read, message) {
    for (let attempt = 0; attempt < 300; attempt++) {
      const result = await read();
      if (result) return result;
      await wait(10);
    }
    throw new Error(message);
  }
  let viewport = { width: 1280, height: 900 };
  function setViewport(width, height) {
    viewport = { width, height };
    return web.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
      ...viewport, deviceScaleFactor: 1, mobile: false,
    });
  }
  async function shot(name) {
    await wait(420);
    const { data } = await web.debugger.sendCommand('Page.captureScreenshot', {
      format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, ...viewport, scale: 1 },
    });
    fs.writeFileSync(path.join(output, `${name}.png`), Buffer.from(data, 'base64'));
  }
  const failure = error => { console.error(error); app.exit(1); };
  web.once('did-finish-load', async () => {
    try {
      await until(() => js('!!document.querySelector(".home-view")'), 'Home never rendered');
      const startupMs = Math.round(process.uptime() * 1000);
      web.debugger.attach('1.3');
      await setViewport(1280, 900);
      assert.equal(await js('typeof require'), 'undefined');
      assert.equal(await js('location.protocol'), 'file:');
      await until(() => js('!document.querySelector(".window-titlebar").hidden'), 'Linux title bar unavailable');
      const maximize = '[data-window="toggleMaximize"]';
      await click(maximize);
      await until(() => js(`document.querySelector('${maximize}').ariaLabel === "Restore window" &&
        !!document.querySelector('${maximize} .restore-icon')`), 'Restore icon did not display');
      await click(maximize);
      await until(() => js(`document.querySelector('${maximize}').ariaLabel === "Maximize window"`), 'Window did not restore');
      await js(`const browse = settingsActions.browseFolder;
        settingsActions.browseFolder = () => (window.folderResult = browse()); void 0;`);
      const openSettings = async () => js(`new Promise(resolve => {
        const start = performance.now();
        const ready = () => document.querySelector('.settings-list');
        const observer = new MutationObserver(() => {
          if (ready()) { observer.disconnect(); resolve(performance.now() - start); }
        });
        observer.observe(document.querySelector('#viewRoot'), { childList: true, subtree: true });
        document.querySelector('.nav-item[data-route="settings"]').click();
        if (ready()) { observer.disconnect(); resolve(performance.now() - start); }
        setTimeout(() => { observer.disconnect(); resolve(-1); }, 3000);
      })`);
      const firstEntryMs = await openSettings();
      assert.ok(firstEntryMs >= 0, 'Settings never rendered');
      assert.ok(await js('!!document.querySelector("#reactView .settings-list")'));
      const entries = [];
      for (let i = 0; i < 24; i++) {
        await route('home');
        entries.push(await openSettings());
      }
      assert.ok(entries.every(value => value >= 0));
      const memory = app.getAppMetrics().filter(process => ['Browser', 'Tab', 'GPU'].includes(process.type))
        .map(({ type, memory }) => ({ type, rssMiB: +(memory.workingSetSize / 1024).toFixed(1) }));
      assert.equal(await js("getComputedStyle(themeSelect, '::picker(select)').appearance"), 'base-select');
      assert.equal(await js('appearanceStyleSelect.value'), 'seyn');
      await shot('dark');
      for (const mode of ['oled', 'light']) {
        await js(`themeSelect.value = '${mode}'; themeSelect.dispatchEvent(new Event('change', { bubbles: true }))`);
        await until(() => saved().theme === mode, 'Theme was not persisted');
        assert.equal(await js('document.documentElement.dataset.theme'), mode);
        await shot(mode);
      }
      await click('#autoReplaySetting');
      await until(() => saved().autoReplay === true, 'Repeat was not persisted');
      assert.equal(await js('state.queue.repeat'), 'one');
      await click('.player-bar [data-action="repeat"]');
      await until(() => js('!autoReplaySetting.checked'), 'Repeat did not update from player');
      await until(() => saved().autoReplay === false, 'Turning off repeat was not persisted');
      assert.equal(await js('state.queue.repeat'), 'off');
      await click('#syncLyricsSetting');
      await until(() => saved().syncLyrics === false, 'Lyrics setting was not persisted');
      assert.equal(await js('settingsVolume.style.getPropertyValue("--progress")'), '5%');
      await js(`Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(settingsVolume, '0.18');
        settingsVolume.dispatchEvent(new Event('input', { bubbles: true }))`);
      await until(() => saved().volume === 0.18, 'Volume was not persisted');
      assert.equal(await js('player.volume'), 0.18);
      assert.equal(await js('settingsVolume.style.getPropertyValue("--progress")'), '18%');
      const beforeRemove = saved();
      await js("historySong.value = 'old'; historySong.dispatchEvent(new Event('change', { bubbles: true }))");
      assert.equal(await js("historySong.querySelector('selectedcontent strong').textContent"), 'Old track');
      assert.ok(await js("historySong.querySelector('selectedcontent img').src"));
      await click('[data-remove-history-song]');
      await until(() => !saved().history.some(track => track.id === 'old'), 'Song removal was not persisted');
      assert.deepEqual(saved().history, beforeRemove.history.filter(track => track.id !== 'old'));
      for (const field of ['liked', 'likedSongs', 'playCounts', 'playlists']) assert.deepEqual(saved()[field], beforeRemove[field]);
      const beforeClear = saved();
      await click('[data-clear-history]');
      await click('[data-playlist-cancel]');
      assert.deepEqual(saved().history, beforeClear.history);
      assert.deepEqual(saved().playCounts, beforeClear.playCounts);
      await click('[data-clear-history]');
      failNextSave = true;
      await click('[data-confirm-clear-history]');
      await until(() => js('!!document.querySelector(".storage-notice [role=alert]")'), 'Missing save failure notice');
      assert.deepEqual(await js('state.history'), beforeClear.history);
      assert.deepEqual(saved().playCounts, beforeClear.playCounts);
      await click('.storage-notice button');
      await click('[data-clear-history]');
      await click('[data-confirm-clear-history]');
      await until(() => saved().history.length === 0, 'History was not cleared');
      assert.deepEqual(saved().playCounts, {});
      assert.deepEqual(await js('[state.history, state.playCounts]'), [[], {}]);
      for (const key of ['liked', 'likedSongs', 'playlists']) {
        assert.deepEqual(saved()[key], beforeClear[key]);
        assert.deepEqual(await js(`state.${key}`), beforeClear[key]);
      }
      assert.ok(fs.existsSync(path.join(cache, 'audit000001.mp3')));
      await click('[data-clear-cache]');
      await until(() => js('document.querySelector(".settings-list").textContent.includes("0 cached files")'), 'Cache count did not refresh');
      assert.equal(fs.existsSync(path.join(cache, 'audit000001.mp3')), false);

      const previousSongs = await js('state.songs');
      assert.ok(previousSongs.length);
      const choose = async choice => {
        folderChoice = choice;
        await click('[data-browse-folder]');
        await js('window.folderResult');
      };
      await choose({ canceled: true, filePaths: [] });
      assert.deepEqual(await js('state.songs'), previousSongs);
      assert.equal(await js('state.musicFolder'), fixtures);
      assert.equal(saved().musicFolder, fixtures);
      const empty = fs.mkdtempSync(path.join(profile, 'empty-'));
      await choose({ canceled: false, filePaths: [empty] });
      assert.deepEqual(await js('state.songs'), []);
      assert.equal(await js('state.musicFolder'), empty);
      assert.equal(saved().musicFolder, empty);
      await choose({ canceled: false, filePaths: [fixtures] });
      assert.deepEqual(await js('state.songs'), previousSongs);
      await route('library');
      await until(() => js('!!document.querySelector("#reactView .track-row")'), 'Library did not mount');
      await js('window.audioBefore = player; window.pauses = 0; player.addEventListener("pause", () => window.pauses++)');
      const clickToPlayingMs = await js(`new Promise(resolve => {
        const start = performance.now();
        player.addEventListener('playing', () => resolve(performance.now() - start), { once: true });
        document.querySelector('.track-row [data-play]').click();
      })`);
      await until(() => js('state.playing && player.currentTime > 0.2'), 'Audio did not start');
      const providerCallsBefore = metadataCalls;
      const before = await media();
      for (let i = 0; i < 8; i++) { await openSettings(); await route('library'); }
      await openSettings();
      await selectStyle('warm');
      await until(() => js('document.documentElement.classList.contains("calendar-preview")'), 'Warm style was not applied');
      assert.equal(saved().appearanceStyle, 'warm');
      assert.equal(await js('document.documentElement.dataset.theme'), 'light');
      await selectStyle('seyn');
      await until(() => js('!document.documentElement.classList.contains("calendar-preview")'), 'Seyn style was not restored');
      assert.equal(saved().appearanceStyle, 'seyn');
      await wait(280);
      const after = await media();
      assert.ok(after.same && !after.paused && after.time > before.time && after.source === before.source);
      assert.equal(after.pauses, before.pauses);
      assert.equal(metadataCalls, providerCallsBefore);
      const seekMs = await js(`new Promise(resolve => {
        const start = performance.now();
        player.addEventListener('seeked', () => resolve(performance.now() - start), {once:true});
        seek.value = '15'; seek.dispatchEvent(new Event('input', { bubbles: true }));
      })`);
      assert.ok((await media()).time >= 14.9);
      await route('library');
      await js(`ui.settings.getSnapshot = () => { throw new Error('Injected settings failure'); }; void 0;`);
      await route('settings');
      await until(() => js('!!document.querySelector("#reactView [data-retry-view]")'), 'Settings recovery missing');
      await js('ui.settings.getSnapshot = settingsSnapshot.getSnapshot; void 0;');
      await click('[data-retry-view]');
      await until(() => js('!!document.querySelector(".settings-list")'), 'Settings did not recover');
      assert.equal((await media()).pauses, before.pauses);
      assert.equal((await media()).source, before.source);
      await setViewport(820, 680);
      await shot('compact');
      await click('#playerQueue');
      assert.equal(await js('document.querySelector(".workspace").inert'), true);
      await click('#closeContextPanel');
      assert.equal(await js('document.querySelector(".workspace").inert'), false);
      const metrics = { startupMs, memory, firstEntryMs, warmEntryMedianMs: median(entries), clickToPlayingMs, seekMs,
        navigationAudioBeforeSec: before.time, navigationAudioAfterSec: after.time, metadataCallsDuringNavigation: 0 };
      fs.writeFileSync(path.join(output, 'metrics.json'), JSON.stringify(metrics, null, 2));
      console.log(JSON.stringify(metrics));
      app.quit();
    } catch (error) { failure(error); }
  });
});
require('../main.js');
