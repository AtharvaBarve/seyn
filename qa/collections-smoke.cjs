// Run with Electron, a generated MP3 fixture directory and an empty profile directory.
// Run again with the same arguments plus "restart" to check persistence in a fresh process.
const { app, dialog, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { setTimeout: wait } = require('node:timers/promises');

const [fixtures, profile, mode] = process.argv.slice(2);
fs.mkdirSync(profile, { recursive: true });
app.setPath('userData', profile);
if (mode === 'restart') {
  // Simulate older profiles that saved a separate row for every play.
  const service = require('../src/main/services/profileService').createProfileService(profile);
  const settings = structuredClone(service.read());
  settings.history.unshift({
    ...settings.history.at(-1),
    historyEntryId: 'legacy-replay',
    playedAt: Date.now(),
  });
  service.update(settings);
  service.close();
}
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [fixtures] });
const handle = ipcMain.handle.bind(ipcMain);
let metadataCalls = 0;
ipcMain.handle = (channel, listener) => handle(channel, channel === 'search-youtube' ? () => {
  metadataCalls++;
  return { ok: true, value: [] };
} : listener);

app.once('browser-window-created', (_, win) => {
  const web = win.webContents;
  const js = expression => web.executeJavaScript(expression, true);
  const click = selector => js(`document.querySelector(${JSON.stringify(selector)}).click()`);
  async function until(expression) {
    for (let attempt = 0; attempt < 300; attempt++) {
      if (await js(expression)) return;
      await wait(10);
    }
    throw new Error(expression);
  }
  const present = selector => until(`!!document.querySelector(${JSON.stringify(selector)})`);
  const rows = (selector = '#reactView') => js(`[...document.querySelectorAll('${selector} .track-copy strong')].map(node => node.textContent)`);
  const queue = () => js('state.queue.items.map(entry => entry.track.title)');
  const titles = { library: 'Library', history: 'History', likes: 'Liked songs' };
  async function route(name) {
    await click(`.nav-item[data-route="${name}"]`);
    await until(`document.querySelector('#reactView h1')?.textContent === ${JSON.stringify(titles[name] || 'Settings')}`);
  }
  async function play(index, title) {
    await js(`document.querySelectorAll('#reactView [data-play]')[${index}].click()`);
    await until(`state.playing && state.currentSong.title === "${title}"`);
  }
  async function sortHistory(value) {
    await js(`(() => {
      const select = document.querySelector('.history-sort select');
      select.value = ${JSON.stringify(value)};
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
  }

  web.once('did-finish-load', async () => {
    try {
      await present('.home-view');
      if (mode === 'restart') {
        await route('library');
        assert.deepEqual(await rows(), ['Alpha', 'Beta', 'Gamma #1']);
        await route('likes');
        assert.deepEqual(await rows(), ['Beta', 'Alpha']);
        await route('history');
        assert.deepEqual(await rows(), ['Beta', 'Alpha']);
        const plays = await js('state.history.map(({ historyEntryId, playedAt }) => ({ historyEntryId, playedAt }))');
        assert.equal(new Set(plays.map(play => play.historyEntryId)).size, 2);
        assert.ok(plays.every(play => play.historyEntryId !== 'legacy-replay'));
        assert.ok(plays.every((play, index) => play.playedAt > 1 && (index === 0 || play.playedAt <= plays[index - 1].playedAt)));
        assert.equal(await js('state.playlists[0].songs[0].title'), 'Beta');
        await route('settings');
        await click('[data-clear-history]');
      await click('[data-confirm-clear-history]');
        await route('history');
        await present('#reactView .empty');
        assert.deepEqual(await rows(), []);
        console.log('Collections persistence and history clearing passed');
        app.quit();
        return;
      }

      await route('history');
      await present('#reactView .empty');
      await route('likes');
      await present('#reactView .empty');
      await route('library');
      await click('#reactView [data-browse-folder]');
      await until('document.querySelectorAll("#reactView .track-row").length === 3');
      const library = await rows();
      assert.deepEqual(library, ['Alpha', 'Beta', 'Gamma #1']);

      await js('document.querySelectorAll("#reactView [data-like]")[1].click()');
      await route('likes');
      assert.deepEqual(await rows(), ['Beta']);
      await route('library');
      await present('#reactView [data-like].liked');
      await js('document.querySelector("#reactView [data-like]").focus()');
      web.sendInputEvent({ type: 'keyDown', keyCode: 'Space' });
      web.sendInputEvent({ type: 'keyUp', keyCode: 'Space' });
      await until('document.querySelectorAll("#reactView [data-like].liked").length === 2');

      await play(0, 'Alpha');
      assert.deepEqual(await queue(), library);
      await play(1, 'Beta');
      await route('history');
      assert.deepEqual(await rows(), ['Beta', 'Alpha']);
      const firstPlays = await js('state.history.map(({ historyEntryId, playedAt }) => ({ historyEntryId, playedAt }))');
      await sortHistory('title');
      await until('document.querySelector("#reactView .track-copy strong")?.textContent === "Alpha"');
      assert.deepEqual(await rows(), ['Alpha', 'Beta']);
      await play(0, 'Alpha');
      assert.deepEqual(await queue(), ['Alpha', 'Beta']);
      await until('document.querySelector("#reactView .track-row.current strong")?.textContent === "Alpha"');
      await sortHistory('first-played');
      await until('document.querySelector("#reactView .track-copy strong")?.textContent === "Beta"');
      assert.deepEqual(await rows(), ['Beta', 'Alpha']);
      assert.deepEqual(await js('state.history.map(({ historyEntryId, playedAt }) => ({ historyEntryId, playedAt }))'), firstPlays);
      assert.equal(await js('state.playCounts[trackKey(state.currentSong)]'), 2);
      assert.equal(await js('document.querySelectorAll("#reactView .track-row.current").length'), 1);
      assert.deepEqual(await js('ui.home.getSnapshot().continueListening.map(track => track.title)'), ['Beta', 'Alpha']);
      await route('likes');
      await js('document.querySelectorAll("#reactView [data-like]")[1].click()');
      await until('document.querySelectorAll("#reactView .track-row").length === 1');
      await route('history');
      await click('#reactView [data-like]:not(.liked)');
      await route('likes');
      assert.deepEqual(await rows(), ['Beta', 'Alpha']);
      await play(0, 'Beta');
      assert.deepEqual(await queue(), ['Beta', 'Alpha']);

      const artwork = pathToFileURL(path.join(__dirname, '../prototype/assets/ocean.svg')).href;
      await js(`window.beforeArtwork = collectionSnapshots.likes.getSnapshot();
        upgradeSavedArtwork({ ...state.currentSong, thumbnail: ${JSON.stringify(artwork)} })`);
      await until(`document.querySelector('#reactView .track-row img')?.src === ${JSON.stringify(artwork)}`);
      assert.equal(await js(`beforeArtwork.tracks[0].thumbnail !== ${JSON.stringify(artwork)} &&
        beforeArtwork.tracks[1] === collectionSnapshots.likes.getSnapshot().tracks[1]`), true);

      await click('#reactView [data-add-playlist]');
      await js('playlistName.value = "From likes"; playlistName.form.requestSubmit()');
      assert.equal(await js('state.playlists[0].songs[0].title'), 'Beta');

      await js(`window.collectionProbe = { audio: player, time: player.currentTime, source: player.currentSrc, pauses: 0, rows: 0, subscriptions: 0 };
        player.addEventListener('pause', () => collectionProbe.pauses++);
        const props = ui.library;
        ui.library = {
            ...props,
            artUrl(...args) { collectionProbe.rows++; return props.artUrl(...args); },
            subscribe(listener) {
              collectionProbe.subscriptions++;
              const unsubscribe = props.subscribe(listener);
              return () => { collectionProbe.subscriptions--; unsubscribe(); };
            },
        };
        ui.history.getSnapshot = () => { throw new Error('Injected collection render failure'); }; void 0;`);
      const providerCalls = metadataCalls;
      await route('library');
      await until('collectionProbe.subscriptions === 1');
      const rowRenders = await js('collectionProbe.rows');
      await js('for (let i = 0; i < 20; i++) player.dispatchEvent(new Event("timeupdate"))');
      await wait(120);
      assert.equal(await js('collectionProbe.rows'), rowRenders);
      await js('toggleLike({ id: "offscreen", title: "Offscreen" })');
      await wait(40);
      assert.equal(await js('collectionProbe.rows'), rowRenders);
      await js('toggleLike(findSong("offscreen"))');
      await js('toggleLike(state.songs[2])');
      await until('collectionProbe.rows > ' + rowRenders);
      assert.equal(await js('collectionProbe.rows'), rowRenders + 1);
      await js('toggleLike(state.songs[2])');

      await click('.nav-item[data-route="history"]');
      await present('#reactView [data-retry-view]');
      assert.equal(await js('collectionProbe.subscriptions'), 0);
      assert.equal(await js('document.querySelectorAll("#reactView .track-row").length'), 0);
      await js('ui.history.getSnapshot = collectionSnapshots.history.getSnapshot; void 0;');
      await click('[data-retry-view]');
      await present('#reactView .track-row');
      assert.deepEqual(await rows(), ['Beta', 'Alpha']);
      assert.equal(await js('player === collectionProbe.audio && player.currentSrc === collectionProbe.source && !player.paused && player.currentTime > collectionProbe.time && collectionProbe.pauses === 0'), true);
      assert.equal(metadataCalls, providerCalls);

      web.debugger.attach('1.3');
      for (const width of [1280, 820]) {
        await web.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width, height: 720, deviceScaleFactor: 1, mobile: false });
        for (const theme of ['light', 'oled', 'dark']) {
          await js(`settingsActions.setTheme("${theme}")`);
          for (const name of Object.keys(titles)) {
            await route(name);
            const details = `host => {
              const row = document.querySelector(host + ' .track-row');
              const action = row.querySelector('[data-add-playlist]');
              const style = getComputedStyle(row);
              return {
                theme: document.documentElement.dataset.theme,
                actionVisible: !!action.getClientRects().length && action.getBoundingClientRect().right <= innerWidth,
                display: style.display,
                columns: style.gridTemplateColumns,
                color: style.color,
                height: row.getBoundingClientRect().height,
              };
            }`;
            const layout = await js(`(${details})('#reactView')`);
            assert.equal(layout.theme, theme);
            assert.ok(layout.actionVisible);
            assert.equal(layout.display, 'grid');
            assert.ok(layout.height > 0 && layout.columns !== 'none');
            await route('settings');
            await route(name);
            assert.deepEqual(await js(`(${details})('#reactView')`), layout);
          }
        }
      }
      console.log('Collections scan, keyboard, shared actions, ordering, artwork, rendering, recovery, playback and layouts passed');
      app.quit();
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
  });
});

require('../main.js');
