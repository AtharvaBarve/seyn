// Run with Electron and the generated Alpha.mp3 fixture directory.
const { app, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'seyn-virtual-'));
app.setPath('userData', profile);
const sizes = [100, 1000, 5000];
const tracks = Array.from({ length: 5000 }, (_, i) => ({
  id: 'song-' + i, title: 'Track ' + i, artist: 'QA', source: 'local',
  path: path.resolve(process.argv[2], 'Alpha.mp3'),
}));
const playlists = sizes.map(size => ({ id: String(size), name: String(size), songs: tracks.slice(0, size) }));
const settings = path.join(profile, 'settings.json');
fs.writeFileSync(settings, JSON.stringify({ playlists, volume: 0.01 }));
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (name, handler) => handle(name, name === 'search-youtube' ? () => ({ ok: true, value: [] }) : handler);

app.once('browser-window-created', (_, win) => {
  const web = win.webContents;
  const sort = require('./playlist-sort.cjs')(web);
  const js = expr => web.executeJavaScript(expr, true);
  const click = selector => js(`document.querySelector('${selector}').click()`);
  const when = async expr => {
    for (let i = 0; i < 300; i++) {
      if (await js(expr)) return;
      await wait(15);
    }
    throw Error(expr);
  };
  const key = async (keyCode, modifiers = []) => {
    for (const type of ['keyDown', 'keyUp']) web.sendInputEvent({ type, keyCode, modifiers });
    await wait(70);
  };
  const memory = () => Math.round(app.getAppMetrics().find(m => m.pid === web.getOSProcessId()).memory.workingSetSize / 1024);
  const route = name => click(`.nav-item[data-route=${name}]`);
  const open = async size => {
    await when('!!document.querySelector(".playlist-list")');
    return js(`new Promise(resolve => {
      const start = performance.now();
      const observer = new MutationObserver(() => {
        if (!document.querySelector('.virtual-list .track-row')) return;
        observer.disconnect();
        resolve(Math.round(performance.now() - start));
      });
      observer.observe(viewRoot, { subtree: true, childList: true });
      document.querySelector('[data-open-playlist="${size}"]').click();
    })`);
  };
  web.once('did-finish-load', async () => {
    try {
      await when('!!document.querySelector(".home-view")');
      win.focus();
      web.focus();
      web.debugger.attach('1.3');
      const resize = width => web.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
        width, height: 760, deviceScaleFactor: 1, mobile: false,
      });
      await resize(1280);
      await route('playlists');
      for (const size of sizes) {
        const firstMs = await open(size);
        await click('[data-playlist-back]');
        const warmMs = await open(size);
        await wait(150);
        const mounted = await js('document.querySelectorAll(".track-row").length');
        assert.ok(mounted > 5 && mounted < 40);
        assert.equal(await js('document.querySelector("[role=listitem]").ariaSetSize'), String(size));
        const p95 = await js(`(async () => {
          const frames = [];
          let last = await new Promise(requestAnimationFrame);
          for (let i = 1; i <= 40; i++) {
            viewRoot.scrollTop = i * 100;
            const now = await new Promise(requestAnimationFrame);
            frames.push(now - last);
            last = now;
          }
          viewRoot.scrollTop = 0;
          return Math.round(frames.sort((a,b) => a-b)[37] * 10) / 10;
        })()`);
        await when(`!!document.querySelector('[data-track-index="0"]')`);
        await web.debugger.sendCommand('HeapProfiler.collectGarbage');
        const heap = await web.debugger.sendCommand('Runtime.getHeapUsage');
        console.log('VIRTUAL', JSON.stringify({ size, firstMs, warmMs, mounted, p95, rss: memory(), heap: Math.round(heap.usedSize / 1048576 * 10) / 10 }));
        if (size < 5000) await click('[data-playlist-back]');
      }

      await resize(740);
      await js('document.querySelector(".track-copy").focus()');
      await key('End');
      await when('document.activeElement.dataset.play === "song-4999"');
      await key('Up');
      await when('document.activeElement.dataset.play === "song-4998"');
      await js('document.querySelector("[data-playlist-remove=\\"4998\\"]").focus()');
      await key('Tab');
      await when('document.activeElement.dataset.play === "song-4999"');
      await key('Tab', ['shift']);
      await when('document.activeElement.dataset.playlistRemove === "4998"');
      await sort.keyboard(4998, -1);
      await when('document.activeElement.closest("[data-track-index]").dataset.trackIndex === "4997"');
      await click('[data-playlist-remove="4997"]');
      await when('document.activeElement.dataset.playlistRemove === "4997"');
      await click('[data-like="song-4999"]');
      await when('state.liked.includes("song-4999")');
      await click('[data-play="song-4999"]');
      await when('state.playing && player.currentTime > 0.2');
      assert.equal(await js('state.queue.items.length === 4999 && state.queue.items.every((e,i) => e.track.id === selectedPlaylist().songs[i].id)'), true);
      await js('window.audioProbe = { node: player, time: player.currentTime, pauses: 0 }; player.addEventListener("pause", () => audioProbe.pauses++)');
      await click('#miniPlayer');
      await when('viewRoot.scrollTop === 0 && !!document.querySelector(".now-playing")');
      await click('[data-collapse-now]');
      await when('viewRoot.scrollTop > 290000 && document.querySelector(".track-row.current img")?.naturalWidth > 0');
      await js('document.querySelector(".track-row.current .track-copy").focus()');
      await key('Home');
      await when('document.activeElement.dataset.play === "song-0"');
      await js("window.dragSource = document.querySelector('.track-row')");
      await sort.lift(0);
      await when('!!document.querySelector(".queue-drag-preview")');
      await sort.mouse('mouseMoved', await js('({x: viewRoot.getBoundingClientRect().x+100, y:viewRoot.getBoundingClientRect().bottom-8})'), { buttons:1 });
      await when('viewRoot.scrollTop > 150');
      await js('viewRoot.scrollTop = 61000');
      await when(`!!document.querySelector('[data-track-index="1000"]')`);
      assert.equal(await js('dragSource.isConnected'), true);
      await js(`document.querySelector('[data-track-index="1000"]').scrollIntoView({ block:'center' })`);
      await wait(120);
      const target = await sort.point(1000);
      await sort.mouse('mouseMoved', target, { buttons:1 });
      await wait(120);
      await sort.release(target);
      await when('selectedPlaylist().songs[1000].id === "song-0"');
      await wait(250);
      assert.equal(require('./read-profile.cjs')(profile).playlists.at(-1).songs[1000].id, 'song-0');
      const rss = [];
      for (let i = 0; i < 12; i++) {
        await route('home');
        await when('!!document.querySelector(".home-view")');
        await route('playlists');
        await when('!!document.querySelector(".virtual-list .track-row")');
        if (i % 4 === 3) {
          await web.debugger.sendCommand('HeapProfiler.collectGarbage');
          rss.push(memory());
        }
      }
      await wait(Math.max(0, 30000 - await js('player.currentTime * 1000')));
      await when('player.currentTime >= 30');
      assert.equal(await js('player === audioProbe.node && !player.paused && audioProbe.pauses === 0'), true);
      console.log('CONTINUITY', await js('player.currentTime'), rss);
      app.quit();
    } catch (error) { console.error(error); app.exit(1); }
  });
});
require('../main.js');
