// Run with Electron and a directory containing the generated Alpha, Beta and Gamma #1 MP3s.
const { app, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');

const fixtures = process.argv[2];
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'seyn-panels-'));
const lyricTracks = ['lyrics00001', 'lyrics00002', 'lyrics00003'];
app.setPath('userData', profile);
fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ musicFolder: fixtures, volume: 0.02 }));
fs.mkdirSync(path.join(profile, 'cache'));
for (const id of lyricTracks) fs.copyFileSync(path.join(fixtures, 'Alpha.mp3'), path.join(profile, 'cache', id + '.mp3'));

const requests = [];
const cancellations = [];
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel, listener) => {
  if (channel === 'search-youtube') handle(channel, () => ({ ok: true, value: [] }));
  else if (channel === 'get-lyrics') handle(channel, (_event, videoId, source, id) => new Promise(resolve => {
    requests.push({ videoId, source, id, resolve });
  }));
  else if (channel === 'cancel-request') handle(channel, (event, id) => {
    cancellations.push(id);
    return listener(event, id);
  });
  else handle(channel, listener);
};

async function until(read, label) {
  for (let i = 0; i < 400; i++) {
    const result = await read();
    if (result) return result;
    await wait(10);
  }
  throw new Error(label);
}

app.once('browser-window-created', (_, win) => {
  const web = win.webContents;
  const js = async expression => {
    try {
      return await web.executeJavaScript(expression, true);
    } catch (error) {
      throw new Error(`Renderer evaluation failed: ${expression}`, { cause: error });
    }
  };
  const when = expression => until(() => js(expression), expression);
  const present = selector => when(`!!document.querySelector(${JSON.stringify(selector)})`);
  const click = async selector => {
    await present(selector);
    await js(`document.querySelector(${JSON.stringify(selector)}).click()`);
  };
  const route = name => click(`.nav-item[data-route="${name}"]`);
  const tab = name => click(`.panel-tab[data-panel="${name}"]`);
  const current = title => when(`state.playing && state.currentSong.title === ${JSON.stringify(title)}`);
  const queue = (host = '#reactPanel') => js(`[...document.querySelectorAll('${host} .queue-row:not(.current) strong')].map(el => el.textContent)`);
  const order = async (expected, host = '#reactPanel') => until(async () =>
    JSON.stringify(await queue(host)) === JSON.stringify(expected), `${host} upcoming ${expected.join(', ')}`);
  const activeLine = index => present(`#reactPanel [data-lyric-index="${index}"].active`);
  const request = (index, occurrence = 1) => until(() =>
    requests.filter(item => item.videoId === lyricTracks[index])[occurrence - 1], `Lyrics request for ${lyricTracks[index]} #${occurrence}`);
  const playLyrics = index => js(`playSong({ videoId: '${lyricTracks[index]}', title: 'Lyrics ${index}', source: 'youtube-music' })`);
  const finishTrack = () => js('playback.seek(player.duration - 0.12)');
  const key = async (code, char, modifiers) => {
    await web.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'rawKeyDown', code, key: char, modifiers });
    await web.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', code, key: char, modifiers });
  };
  const sameAudio = () => when('player === panelProbe.audio && player.currentSrc === panelProbe.source && !player.paused && player.currentTime > panelProbe.time && panelProbe.pauses === 0');
  async function probeRecovery(panel, selector) {
    await tab(panel === 'queue' ? 'lyrics' : 'queue');
    await js(`window.readPanel = ui.${panel}.getSnapshot;
      ui.${panel}.getSnapshot = () => { throw new Error('Injected panel failure'); }; void 0;`);
    await tab(panel);
    await present('#reactPanel [data-retry-view]');
    assert.equal(await js('document.querySelectorAll("#reactPanel .queue-row, #reactPanel .lyric-line").length'), 0);
    await js(`ui.${panel}.getSnapshot = readPanel; void 0;`);
    await click('#reactPanel [data-retry-view]');
    await present(`#reactPanel ${selector}`);
    await sameAudio();
  }

  web.once('did-finish-load', async () => {
    try {
      await present('#reactView .home-view');
      web.debugger.attach('1.3');
      await web.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
      await web.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await js(`window.panelReads = { queue: 0, queueRows: 0, lyrics: 0, boundaries: 0, subscriptions: 0 };
        const queueProps = ui.queue, lyricsProps = ui.lyrics;
        ui.queue = { ...queueProps,
          getSnapshot() { panelReads.queue++; return queueProps.getSnapshot(); },
          artUrl(...args) { panelReads.queueRows++; return queueProps.artUrl(...args); },
        };
        ui.lyrics = { ...lyricsProps,
          getSnapshot() { panelReads.lyrics++; return lyricsProps.getSnapshot(); },
          cursor: { ...lyricsProps.cursor, subscribe(listener) {
            panelReads.subscriptions++;
            const unsubscribe = lyricsProps.cursor.subscribe(() => { panelReads.boundaries++; listener(); });
            return () => { panelReads.subscriptions--; unsubscribe(); };
          } },
        }; void 0;`);
      await click('#playerLyrics');
      await present('#reactPanel .empty');
      assert.match(await js('document.querySelector("#reactPanel .empty").textContent'), /No track selected/);
      await click('#playerQueue');
      await present('#reactPanel .queue-empty');

      await route('library');
      await click('#reactView [data-play]');
      await current('Alpha');
      await order(['Beta', 'Gamma #1']);
      const queueReads = await js('[panelReads.queue, panelReads.queueRows]');
      await js('for (let i = 0; i < 20; i++) player.dispatchEvent(new Event("timeupdate"))');
      await wait(75);
      assert.deepEqual(await js('[panelReads.queue, panelReads.queueRows]'), queueReads);
      assert.equal(await js('document.querySelector(".queue-row.current [data-remove-queue]").disabled'), true);

      await js('window.movedButton = document.querySelector("#reactPanel .queue-sortable [data-play-queue]"); movedButton.focus()');
      await key('ArrowDown', 'ArrowDown', 1);
      await order(['Gamma #1', 'Beta']);
      assert.equal(await js('document.activeElement === movedButton'), true);
      const [from, to] = await js(`Array.from(document.querySelectorAll('#reactPanel .queue-sortable'), row => {
        const rect = row.getBoundingClientRect();
        return { x: rect.x + 22, y: rect.y + rect.height / 2 };
      })`);
      const mouse = (type, point, extra = {}) => web.debugger.sendCommand('Input.dispatchMouseEvent', { type, ...point, ...extra });
      await mouse('mousePressed', from, { button: 'left', buttons: 1, clickCount: 1 });
      await mouse('mouseMoved', { x: from.x, y: from.y + 8 }, { buttons: 1 });
      await present('.queue-drag-preview');
      await mouse('mouseMoved', to, { buttons: 1 });
      await when("document.querySelectorAll('#reactPanel .queue-sortable')[1].getBoundingClientRect().y < " + from.y);
      await mouse('mouseReleased', to, { button: 'left', clickCount: 1 });
      await when("!document.querySelector('.queue-drag-preview')");
      await wait(60); // The pointer sensor suppresses the click generated by releasing a drag.
      await order(['Beta', 'Gamma #1']);

      for (const [action, select, expected] of [
        ['next', 2, ['Gamma #1', 'Beta', 'Gamma #1']],
        ['add', 0, ['Beta', 'Gamma #1', 'Alpha']],
      ]) {
        await click('[data-add-queue]');
        await js(`document.querySelector('.queue-picker select').selectedIndex = ${select}`);
        await click(`.queue-picker button[value="${action}"]`);
        await order(expected);
        await js(`document.querySelectorAll('#reactPanel .queue-row:not(.current) [data-remove-queue]')[${action === 'next' ? 0 : 2}].click()`);
        await order(['Beta', 'Gamma #1']);
      }

      await js(`(() => {
        const original = Math.random;
        Math.random = () => 0;
        try { document.querySelector('.player-bar [data-action="shuffle"]').click(); } finally { Math.random = original; }
      })()`);
      await order(['Gamma #1', 'Beta']);
      await click('#miniPlayer');
      await present('.hero-transport [data-action="shuffle"].active');
      await click('.hero-transport [data-action="shuffle"]');
      await order(['Beta', 'Gamma #1']);
      assert.equal(await js('document.querySelector(".player-bar [data-action=shuffle]").getAttribute("aria-pressed")'), 'false');

      await click('#reactPanel .queue-sortable [data-play-queue]');
      await current('Beta');
      assert.equal(await js('state.queue.previous().track.title'), 'Alpha');
      await finishTrack();
      await current('Gamma #1');
      await order([]);
      await click('.hero-transport [data-action="repeat"]');
      await when('state.queue.repeat === "one"');
      const playbackId = await js('state.activePlaybackRequestId');
      await finishTrack();
      await when(`state.playing && state.currentSong.title === "Gamma #1" && state.activePlaybackRequestId !== ${JSON.stringify(playbackId)}`);
      await click('.player-bar [data-action="repeat"]');
      await when('state.queue.repeat === "off"');
      await click('.player-bar [data-action="previous"]');
      await current('Beta');
      await order(['Gamma #1']);
      await click('[data-clear-queue]');
      await order([]);
      await click('.player-bar [data-action="repeat"]');
      await when('state.queue.repeat === "one"');

      await js(`window.panelProbe = { audio: player, time: player.currentTime, source: player.currentSrc, pauses: 0 };
        player.addEventListener('pause', () => panelProbe.pauses++);`);
      await route('library');
      await probeRecovery('queue', '.queue-row.current');
      await tab('lyrics');
      await present('#reactPanel .empty');
      assert.match(await js('document.querySelector("#reactPanel .empty").textContent'), /Lyrics unavailable/);

      await playLyrics(0);
      const first = await request(0);
      await present('#reactPanel [role=status]');
      await tab('queue');
      await route('home');
      await tab('lyrics');
      await present('#reactPanel [role=status]');
      assert.equal(requests.length, 1);
      await playLyrics(1);
      const second = await request(1);
      await until(() => cancellations.includes(first.id), 'Original lyric request was not cancelled');
      second.resolve({ ok: false, code: 'provider-failed' });
      await present('#reactPanel [role=alert]');
      first.resolve({ ok: true, value: 'Stale lyrics' });
      await wait(60);
      assert.equal(await js('state.lyricsStatus'), 'error');
      await click('[data-retry-lyrics]');
      const retried = await request(1, 2);
      const lines = Array.from({ length: 20 }, (_, index) => ({ start: index * 3, text: `Line ${index}` }));
      retried.resolve({ ok: true, value: { lyrics: '', lines } });
      await activeLine(0);
      await when('panelReads.subscriptions === 1');
      const reads = await js('[panelReads.lyrics, panelReads.boundaries]');
      await js('for (let i = 0; i < 20; i++) player.dispatchEvent(new Event("timeupdate"))');
      await wait(70);
      assert.deepEqual(await js('[panelReads.lyrics, panelReads.boundaries]'), reads);

      await click('#reactPanel [data-lyric-index="10"]');
      await activeLine(10);
      await when('player.currentTime >= 30 && player.currentTime < 31 && document.querySelector("#panelContent").scrollTop > 0');
      await js(`document.querySelector('#reactPanel [data-lyric-index="12"]').focus()`);
      await key('Space', ' ', 0);
      await activeLine(12);
      await when('player.currentTime >= 36 && player.currentTime < 37 && !player.paused');
      await js('settingsActions.setSyncLyrics(false)');
      await when('panelReads.subscriptions === 0 && !document.querySelector("#reactPanel .lyric-line.active")');
      await js('settingsActions.setSyncLyrics(true)');
      await activeLine(12);

      await js('panelProbe.time = player.currentTime; panelProbe.source = player.currentSrc; panelProbe.pauses = 0');
      const beforeFallback = requests.length;
      await probeRecovery('lyrics', '[data-lyric-index="12"].active');
      await when('panelReads.subscriptions === 1');
      assert.equal(requests.length, beforeFallback);
      await playLyrics(2);
      const plain = await request(2);
      plain.resolve({ ok: true, value: 'Plain line one\nPlain line two' });
      await present('#reactPanel .lyric-line.active br');
      await when('panelReads.subscriptions === 0');

      for (const width of [1280, 820]) {
        await web.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width, height: 720, deviceScaleFactor: 1, mobile: false });
        for (const theme of ['light', 'oled', 'dark']) {
          await js(`settingsActions.setTheme('${theme}')`);
          await js('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
          for (const [panel, selector] of [['queue', '.queue-row.current'], ['lyrics', '.lyric-line']]) {
            await tab(panel);
            await present(`#reactPanel ${selector}`);
            const panelNode = `document.querySelector('#reactPanel ${selector}')`;
            await js(`window.panelBeforeExpansion = ${panelNode}`);
            const layout = () => js(`['#contextPanel', '.panel-tabs', '.panel-tab.active', '#reactPanel ${selector}'].map(selector => {
              const node = document.querySelector(selector);
              const style = getComputedStyle(node);
              return [node.getBoundingClientRect().width, style.display, style.padding, style.borderRadius, style.fontSize];
            })`);
            const browsing = await layout();
            assert.equal(await js('document.documentElement.dataset.theme'), theme);
            assert.ok(browsing.every(([w]) => w > 0 && w < width));
            assert.ok(await js(`(() => {
              const style = getComputedStyle(contextPanel);
              return !document.querySelector('.starfield canvas') &&
                style.backgroundColor === 'rgba(0, 0, 0, 0)' && style.backgroundImage === 'none' &&
                style.borderLeftWidth === '1px' && style.borderLeftColor !== 'rgba(0, 0, 0, 0)' && style.boxShadow === 'none' &&
                getComputedStyle(contextPanel.querySelector('.panel-view')).animationName === 'none';
            })()`));
            await click('#miniPlayer');
            await present('#reactView .now-playing');
            assert.equal(await js(`state.panelOpen && state.panel === '${panel}' && ${panelNode} === window.panelBeforeExpansion`), true);
            assert.deepEqual(await layout(), browsing);
            // The compact overlay makes the workspace inert, so exercise the return route directly.
            if (width <= 1100) await js('navigate("collapse-now")');
            else await click('[data-collapse-now]');
            await when('state.currentView !== "now" && !document.body.classList.contains("expanded-player")');
            assert.equal(await js(`state.panelOpen && state.panel === '${panel}' && ${panelNode} === window.panelBeforeExpansion`), true);
            assert.deepEqual(await layout(), browsing);
          }
        }
      }
      await js('document.querySelector(".panel-tab.active").focus()');
      await key('ArrowRight', 'ArrowRight', 0);
      await present('#reactPanel .queue');
      assert.equal(await js('document.querySelector(".workspace").inert'), true);
      await key('Escape', 'Escape', 0);
      await when('!state.panelOpen && !document.querySelector(".workspace").inert');
      await web.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
      await click('#playerLyrics');
      await present('#reactPanel .lyric-line');
      assert.equal(await js('getComputedStyle(document.querySelector(".panel-view")).animationName'), 'panel-enter');
      assert.equal(await js('player === panelProbe.audio && !player.paused'), true);
      assert.equal(requests.length, 4);
      console.log('Queue ordering, drag, keyboard, repeat, advancement, lyric lifecycle, seeking, recovery and layouts passed');
      app.quit();
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
  });
});

require('../main.js');
