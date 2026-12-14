// Electron test. Arguments: fixture directory, output directory, and legacy or react.
const { app, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');

const [fixtures, output, mode, previousProfile] = process.argv.slice(2);
const profile = previousProfile || fs.mkdtempSync(path.join(os.tmpdir(), 'seyn-playlists-'));
const settingsPath = path.join(profile, 'settings.json');
app.setPath('userData', profile);
const disk = () => JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
const track = (id, title) => ({ id, title, artist: 'Fixture Artist', duration: '1:05', source: 'local',
  path: path.join(fixtures, id === 'beta' ? 'Beta.mp3' : 'Alpha.mp3') });
const alpha = track('alpha', 'Alpha');
const beta = track('beta', 'Beta');
const playlists = [0, 10, 100, 1000].map(size => ({
  id: `list-${size}`, name: size ? `${size} tracks` : 'Empty playlist',
  songs: size ? [alpha, beta, ...Array.from({ length: size - 2 }, (_, i) => track(`track-${i}`, `Track ${i + 3}`))] : [],
}));
if (!previousProfile) fs.writeFileSync(settingsPath, JSON.stringify({ musicFolder: fixtures, volume: 0.05, playlists }));
fs.mkdirSync(output, { recursive: true });
const handle = ipcMain.handle.bind(ipcMain);
let metadata = 0;
ipcMain.handle = (channel, listener) => handle(channel, channel !== 'search-youtube' ? listener : () => {
  metadata++;
  return { ok: true, value: [] };
});

app.once('browser-window-created', (_, win) => {
  const web = win.webContents;
  web.setBackgroundThrottling(false);
  const js = expression => web.executeJavaScript(expression, true);
  const click = selector => js(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const route = name => click(`.nav-item[data-route="${name}"]`);
  const open = id => click(`[data-open-playlist="${id}"]`);
  async function until(check, label) {
    for (let i = 0; i < 350; i++) {
      const value = await check();
      if (value) return value;
      await wait(10);
    }
    throw new Error(label);
  }
  const element = selector => until(() => js(`!!document.querySelector(${JSON.stringify(selector)})`), selector);
  async function settledPaint() {
    await js('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  }
  async function viewport(width, height) {
    await web.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width, height, mobile: false, deviceScaleFactor: 1 });
    await settledPaint();
  }
  async function screenshot(name, width, height) {
    await wait(380);
    const {data} = await web.debugger.sendCommand('Page.captureScreenshot', {
      format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width, height, scale: 1 },
    });
    fs.writeFileSync(path.join(output, name + '.png'), Buffer.from(data, 'base64'));
  }
  async function measure(clickSelector, readyExpression) {
    const elapsed = await js(`new Promise((resolve, reject) => {
      const start = performance.now();
      const ready = () => (${readyExpression});
      const observer = new MutationObserver(check);
      const timer = setTimeout(() => { observer.disconnect(); reject(new Error('DOM change timed out')); }, 6500);
      function check() {
        if (!ready()) return;
        clearTimeout(timer);
        observer.disconnect();
        resolve(performance.now() - start);
      }
      observer.observe(document.querySelector('#viewRoot'), {childList:true, subtree:true, attributes:true});
      document.querySelector(${JSON.stringify(clickSelector)}).click();
      check();
    })`);
    return Number(elapsed.toFixed(2));
  }

  web.once('did-finish-load', async () => {
    try {
      await element('.home-view');
      console.log('Home ready');
      web.debugger.attach('1.3');
      await viewport(1280, 900);
      const metrics = { mode, collections: [] };
      const nav = '.nav-item[data-route="playlists"]';
      const overview = '!!document.querySelector(".playlist-list")';
      metrics.firstOverviewMs = await measure(nav, overview);
      if (mode === 'reopen') {
        assert.equal(disk().playlists.some(p => p.name === 'Lifecycle'), false);
        await open('list-1000');
        await until(() => js('document.querySelectorAll("#reactView .track-row").length === 999'), 'Saved removal did not survive restart');
        assert.equal(await js('document.querySelector("#reactView .track-row").dataset.songKey'), 'alpha');
        await click('[data-playlist-back]');
        await element('[data-open-playlist="list-100"]');
        await open('list-100');
        await until(() => js('document.querySelector("#reactView .track-row")?.dataset.songKey === "track-0"'),
          'Saved order did not survive restart');
        console.log('Playlist data survived the Electron restart');
        app.quit();
        return;
      }
      metrics.warmOverviewMs = [];
      for (let i = 0; i < 5; i++) {
        await route('home');
        metrics.warmOverviewMs.push(await measure(nav, overview));
      }
      assert.equal(await js('!!document.querySelector("#reactView .playlist-list")'), mode === 'react');
      console.log('Overview ready');
      for (const size of [0, 10, 100, 1000]) {
        const ready = `!!document.querySelector(".playlist-detail") && document.querySelectorAll(".playlist-detail .track-row").length === ${size}`;
        const card = `[data-open-playlist="list-${size}"]`;
        const firstMs = await measure(card, ready);
        const subsequentMs = [];
        for (let attempt = 0; attempt < 3; attempt++) {
          await click('[data-playlist-back]');
          await element(card);
          subsequentMs.push(await measure(card, ready));
        }
        await settledPaint();
        const rss = app.getAppMetrics().find(({ type }) => type === 'Tab').memory.workingSetSize / 1024;
        const data = { size, firstMs, subsequentMs, rendererMiB: Number(rss.toFixed(1)) };
        if (size) {
          data.reorderMs = await measure('[data-playlist-down="0"]', 'document.querySelector(".track-row")?.dataset.songKey === "beta"');
          await until(() => disk().playlists.find(p => p.id === `list-${size}`).songs[0].id === 'beta', 'Order was not saved');
          await until(() => js(`document.activeElement.matches('[data-playlist-down="1"]')`), 'Focus did not follow reordered track');
          data.removeMs = await measure('[data-playlist-remove="0"]', `document.querySelectorAll(".playlist-detail .track-row").length === ${size - 1}`);
          await until(() => disk().playlists.find(p => p.id === `list-${size}`).songs.length === size - 1, 'Removal was not saved');
        }
        metrics.collections.push(data);
        console.log('Collection measured', JSON.stringify(data));
        await click('[data-playlist-back]');
        await element(card);
      }
      for (const theme of ['dark', 'oled', 'light']) {
        await route('settings');
        await element('#themeSelect');
        await js(`themeSelect.value = '${theme}'; themeSelect.dispatchEvent(new Event('change', {bubbles:true}))`);
        await until(() => js(`document.documentElement.dataset.theme === '${theme}'`), 'Theme did not change');
        for (const [width, height] of [[1280, 900], [820, 680]]) {
          await viewport(width, height);
          await route('playlists');
          await element('.playlist-list');
          await screenshot(`${theme}-${width}-overview`, width, height);
          await open('list-10');
          await element('.playlist-detail');
          await screenshot(`${theme}-${width}-detail`, width, height);
          await click('[data-playlist-back]');
          await element('.playlist-list');
        }
      }

      await click('[data-new-playlist]');
      await element('#playlistName');
      await js('playlistName.value = "Lifecycle"; playlistName.form.requestSubmit()');
      await until(() => disk().playlists.some(p => p.name === 'Lifecycle'), 'Creation was not saved');
      const id = disk().playlists.find(p => p.name === 'Lifecycle').id;
      await route('library');
      await element('#reactView [data-add-playlist]');
      for (let i = 0; i < 2; i++) {
        await js(`document.querySelectorAll('#reactView [data-add-playlist]')[${i}].click()`);
        await element('dialog[open]');
        await click(`[data-pick-playlist="${id}"]`);
      }
      await js('document.querySelector("#reactView [data-add-playlist]").click()');
      assert.equal(await js(`document.querySelector('[data-pick-playlist="${id}"]').disabled`), true);
      await click('[data-playlist-cancel]');
      await route('playlists');
      await element('.playlist-list');
      await open(id);
      await element('.playlist-detail .track-row');
      assert.equal(await js('document.querySelectorAll(".playlist-detail .track-row").length'), 2);
      const initialOrder = await js('[...document.querySelectorAll(".track-row")].map(row => row.dataset.songKey)');
      if (mode === 'react') {
        await js(`const [from, to] = document.querySelectorAll(".playlist-detail .track-row");
          const transfer = new DataTransfer();
          from.dispatchEvent(new DragEvent("dragstart", {bubbles:true, dataTransfer:transfer}));
          to.dispatchEvent(new DragEvent("dragover", {bubbles:true, cancelable:true, dataTransfer:transfer}));
          to.dispatchEvent(new DragEvent("drop", {bubbles:true, cancelable:true, dataTransfer:transfer}));`);
        await until(() => disk().playlists.find(p => p.id === id).songs[0].id === initialOrder[1], 'Drag reorder was not persisted');
        await until(() => js(`document.querySelector('.playlist-detail .track-row')?.dataset.songKey === ${JSON.stringify(initialOrder[1])}`),
          'Dragged row did not move');
        win.focus();
        web.focus();
        await js(`document.querySelector('[data-playlist-down="0"]').focus()`);
        assert.equal(await js(`document.activeElement.matches('[data-playlist-down="0"]')`), true);
        await web.debugger.sendCommand('Input.dispatchKeyEvent', {type:'rawKeyDown', key:' ', code:'Space', windowsVirtualKeyCode:32});
        await web.debugger.sendCommand('Input.dispatchKeyEvent', {type:'keyUp', key:' ', code:'Space', windowsVirtualKeyCode:32});
        await until(() => disk().playlists.find(p => p.id === id).songs[0].id === initialOrder[0], 'Keyboard reorder was not persisted');
      }
      await click('.playlist-detail [data-like]');
      await element('.playlist-detail [data-like].liked');
      const calls = metadata;
      await click('.playlist-detail [data-play]');
      await until(() => js('state.playing && player.currentTime > 0.2'), 'Playlist playback did not start');
      assert.deepEqual(await js('state.queue.items.map(entry => entry.track.id)'), initialOrder);
      await element('.playlist-detail .track-row.current');
      await js('window.playlistAudio = player; window.playlistTime = player.currentTime; window.pauseCount = 0; player.addEventListener("pause", () => pauseCount++);');
      if (mode === 'react') {
        await js(`window.playlistReads = 0; window.playlistSubscriptions = 0; window.playlistRowRenders = 0;
          window.originalPlaylistMount = SeynReactViews.mountPlaylists;
          SeynReactViews = {...SeynReactViews, mountPlaylists(host, props) {
            return originalPlaylistMount(host, {...props, getSnapshot() { playlistReads++; return props.getSnapshot(); },
              artUrl(track, options) {
                if (track && !options?.card) playlistRowRenders++;
                return props.artUrl(track, options);
              },
              subscribe(listener) { playlistSubscriptions++; const unsubscribe = props.subscribe(listener);
                return () => { playlistSubscriptions--; unsubscribe(); }; }});
          }};
          setPlaylistsView("legacy"); setPlaylistsView("react");`);
        await element('#reactView .playlist-detail');
        await until(() => js('playlistSubscriptions === 1'), 'Snapshot subscription did not start');
        const reads = await js('playlistReads');
        const rowRenders = await js('playlistRowRenders');
        await wait(420);
        assert.equal(await js('playlistReads'), reads);
        assert.equal(await js('playlistRowRenders'), rowRenders);
        await js(`(() => {
          const liked = state.liked;
          publishState({ liked: [...liked, "outside-playlist-fixture"] });
          publishState({ liked });
        })()`);
        assert.equal(await js('playlistReads'), reads);
        assert.equal(await js('playlistRowRenders'), rowRenders);
        await click('#reactView .track-row [data-like]');
        await until(() => js(`playlistRowRenders === ${rowRenders + 1}`), 'Liking should render only one track row');
        await click('#reactView .track-row [data-like]');
        await until(() => js(`playlistRowRenders === ${rowRenders + 2}`), 'Unliking should render only one track row');
        for (let cycle = 0; cycle < 3; cycle++) {
          await route('library');
          assert.equal(await js('playlistSubscriptions'), 0);
          await route('playlists');
          await until(() => js('playlistSubscriptions === 1'), 'Snapshot subscription did not return');
        }
        await js(`setPlaylistsView("legacy");
          SeynReactViews = {...SeynReactViews, mountPlaylists(host, props) {
            return originalPlaylistMount(host, {...props, getSnapshot() { throw new Error("Injected Playlists failure"); }});
          }};
          setPlaylistsView("react");`);
        await element('#legacyView .playlist-detail');
        assert.equal(await js('playlistSubscriptions'), 0);
        assert.deepEqual(disk().playlists.find(p => p.id === id).songs.map(song => song.id), initialOrder);
        metrics.positionUpdateSnapshotReads = 0;
        metrics.subscriptionsAfterUnmount = 0;
      }
      await wait(120);
      assert.equal(await js('player === playlistAudio && !player.paused && player.currentTime > playlistTime && pauseCount === 0'), true);
      assert.equal(metadata, calls);
      if (mode === 'react') {
        await js(`window.SeynReactViews = {...window.SeynReactViews, mountPlaylists: originalPlaylistMount};
          setPlaylistsView("react");`);
        await element('#reactView .playlist-detail');
        const artwork = await js(`new URL("prototype/assets/ocean.svg", location.href).href`);
        await js(`const songs = selectedPlaylist().songs;
          playSong({...songs[0], thumbnail: ${JSON.stringify(artwork)}}, songs)`);
        await until(() => disk().playlists.find(p => p.id === id).songs[0].thumbnail === artwork, 'Artwork update was not saved');
        await until(() => js(`document.querySelector("#reactView .track-row img")?.src === ${JSON.stringify(artwork)}`), 'Artwork update did not reach the mounted playlist');
        await click('[data-playlist-back]');
        await element('.playlist-list');
        await js(`const control = document.querySelector('[data-open-playlist="list-100"]');
          control.click();`);
        await until(() => js('document.querySelectorAll("#reactView .track-row").length === 99'), 'Saved collection was not shown');
        await js(`document.querySelector('[data-playlist-down="0"]').click()`);
        await until(() => disk().playlists.find(p => p.id === 'list-100').songs[0].id === 'track-0', 'Persistent reorder was not saved');
        await click('[data-playlist-back]');
        await element('.playlist-list');
        await open(id);
        await element('.playlist-detail');
      }
      await click('[data-delete-playlist]');
      await click('[data-confirm-delete]');
      await until(() => !disk().playlists.some(p => p.id === id), 'Deletion was not persisted');
      await element('.playlist-list');
      fs.writeFileSync(path.join(output, 'metrics.json'), JSON.stringify({ ...metrics, profile }, null, 2));
      console.log(JSON.stringify(metrics));
      app.quit();
    } catch (error) { console.error(error); app.exit(1); }
  });
});
require('../main.js');
