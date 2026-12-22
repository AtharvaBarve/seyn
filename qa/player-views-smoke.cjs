// Run with Electron and a directory containing the generated Alpha, Beta and Gamma #1 MP3s.
const { app, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { setTimeout: wait } = require('node:timers/promises');

const fixtures = process.argv[2];
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'seyn-player-views-'));
app.setPath('userData', profile);
fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ musicFolder: fixtures, volume: 0.05, autoReplay: true }));
const requests = [];
const cancellations = [];
let lyricRequests = 0;
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel, listener) => {
  if (channel === 'search-youtube') handle(channel, () => ({ ok: true, value: [] }));
  else if (channel === 'resolve-playback-source') handle(channel, (_event, track) => new Promise(resolve => {
    requests.push({ ...track, resolve });
  }));
  else if (channel === 'get-lyrics') handle(channel, () => {
    lyricRequests++;
    return { ok: true, value: { lines: [{ start: 0, text: 'Opening' }, { start: 3, text: 'Second line' }] } };
  });
  else if (channel === 'cancel-request') handle(channel, (event, id) => {
    cancellations.push(id);
    return listener(event, id);
  });
  else handle(channel, listener);
};

async function until(read, label) {
  for (let i = 0; i < 300; i++) {
    if (await read()) return;
    await wait(10);
  }
  throw new Error(label);
}

app.once('browser-window-created', (_, win) => {
  const web = win.webContents;
  const js = async expression => {
    try { return await web.executeJavaScript(expression, true); }
    catch (error) { throw new Error(`Renderer evaluation failed: ${expression}`, { cause: error }); }
  };
  const when = expression => until(() => js(expression), expression);
  const present = selector => when(`!!document.querySelector(${JSON.stringify(selector)})`);
  const click = async selector => {
    await present(selector);
    await js(`document.querySelector(${JSON.stringify(selector)}).click()`);
  };
  const route = name => click(`.nav-item[data-route="${name}"]`);
  const playing = title => when(`state.playing && state.currentSong.title === ${JSON.stringify(title)}`);
  const range = (selector, value) => js(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)});
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(node, '${value}');
    node.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  const saved = () => require('./read-profile.cjs')(profile);
  const setViewport = (width, height = 860) => web.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: false,
  });
  const openNow = async () => {
    await click('#miniPlayer');
    await present('#reactView .now-playing');
  };
  const collapseNow = async () => {
    await click('#reactView [data-collapse-now]');
    await when('state.currentView !== "now" && progress.subscriptionCount === 1');
  };
  const artwork = name => pathToFileURL(path.join(__dirname, `../prototype/assets/${name}.svg`)).href;

  web.once('did-finish-load', async () => {
    try {
      await present('#reactPlayer #miniPlayer');
      await when('document.querySelector("#reactPlayer [data-action=repeat]").ariaLabel === "Repeat one"');
      await click('#reactPlayer [data-action="repeat"]');
      await when('state.queue.repeat === "off"');
      web.debugger.attach('1.3');
      await web.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await setViewport(1280);
      await js(`window.playerBefore = player; window.playerPauses = 0;
        player.addEventListener('pause', () => playerPauses++);
        window.playerReads = { compact: 0, expanded: 0, library: 0 };
        for (const [name, key] of [['player','compact'], ['now','expanded']]) {
          const track = ui[name].track;
          const read = track.getSnapshot;
          track.getSnapshot = () => { playerReads[key]++; return read(); };
        }
        ui.library.getSnapshot = () => { playerReads.library++; return collectionSnapshots.library.getSnapshot(); };
        toggleMute(); toggleMute();`);
      await click('#miniPlayer');
      await when('document.querySelector("#reactView .view-title")?.textContent === "Nothing playing"');
      await route('library');
      await click('#reactView [data-play]');
      await playing('Alpha');
      await wait(60);
      const browseReads = await js('[playerReads.compact, playerReads.library]');
      await js('for (let i = 0; i < 20; i++) player.dispatchEvent(new Event("timeupdate"))');
      await wait(80);
      assert.deepEqual(await js('[playerReads.compact, playerReads.library]'), browseReads);

      const transitions = await js('[player.currentTime, playerPauses]');
      await openNow();
      await when('progress.subscriptionCount === 2');
      await wait(45);
      const expandedReads = await js('[playerReads.compact, playerReads.expanded]');
      await js('for (let i = 0; i < 20; i++) player.dispatchEvent(new Event("timeupdate"))');
      await wait(80);
      assert.deepEqual(await js('[playerReads.compact, playerReads.expanded]'), expandedReads);
      assert.equal(await js(`player === playerBefore && player.currentTime > ${transitions[0]} && playerPauses === ${transitions[1]}`), true);

      await click('#reactView .hero-transport [data-action="toggle"]');
      await when('player.paused && playButton.ariaLabel === "Play" && document.querySelector(".hero-transport .play-button").ariaLabel === "Play"');
      await range('#heroSeek', 11);
      await when('Math.abs(player.currentTime - 11) < 0.25 && elapsed.textContent === "0:11" && document.querySelector(".progress-labels span").textContent === "0:11"');
      await range('#seek', 15);
      await when('heroSeek.value === "15" && document.querySelector(".progress-labels span").textContent === "0:15"');
      assert.equal(await js('duration.textContent === document.querySelector(".progress-labels span:last-child").textContent'), true);
      await range('#volume', 0.42);
      await until(() => saved().volume === 0.42, 'Compact volume was not persisted');
      await when('player.volume === 0.42 && expandedVolume.value === "0.42"');
      await range('#expandedVolume', 0.26);
      await when('player.volume === 0.26 && volume.value === "0.26"');
      assert.equal(saved().volume, 0.42);
      await click('#reactView [data-action="mute"]');
      await when('player.volume === 0 && muteButton.ariaLabel === "Unmute" && expandedVolume.value === "0"');
      await click('#muteButton');
      await when('player.volume === 0.26 && expandedVolume.value === "0.26"');
      await range('#volume', 0);
      await when('player.volume === 0 && muteButton.ariaLabel === "Unmute"');
      await click('#muteButton');
      await when('player.volume === 0.26 && volume.value === "0.26"');
      await until(() => saved().volume === 0.26, 'Restored volume was not persisted');
      await click('#playButton');
      await playing('Alpha');
      await when('document.querySelector(".hero-transport .play-button").ariaLabel === "Pause"');

      await click('#reactView [data-like]');
      await present('#reactView [data-like].active');
      await collapseNow();
      await present('#reactView [data-like].liked');
      await openNow();
      await click('#reactView [data-context="queue"]');
      await present('#reactPanel .queue');
      await when('playerQueue.getAttribute("aria-expanded") === "true"');
      await click('#closeContextPanel');
      await when('document.querySelector(".now-panel-actions [data-context=queue]").getAttribute("aria-expanded") === "false"');
      await click('#playerLyrics');
      await present('#reactPanel .empty');

      await js(`(() => {
        const random = Math.random;
        Math.random = () => 0;
        try { document.querySelector('#reactView [data-action=shuffle]').click(); } finally { Math.random = random; }
      })()`);
      await when('state.queue.upcoming()[0].track.title === "Gamma #1" && document.querySelector("#reactPlayer [data-action=shuffle]").ariaPressed === "true"');
      await click('#reactPlayer [data-action="shuffle"]');
      await when('state.queue.upcoming()[0].track.title === "Beta" && document.querySelector("#reactView [data-action=shuffle]").ariaPressed === "false"');
      await js('playback.seek(player.duration - 0.13)');
      await playing('Beta');
      await click('#reactView [data-action="previous"]');
      await playing('Alpha');
      await click('#reactPlayer [data-action="next"]');
      await playing('Beta');
      await collapseNow();
      await route('settings');
      await click('#autoReplaySetting');
      await until(() => saved().autoReplay === true, 'Repeat one was not persisted');
      await when('document.querySelector("#reactPlayer [data-action=repeat]").ariaLabel === "Repeat one"');
      await openNow();
      await when('document.querySelector("#reactView [data-action=repeat]").ariaLabel === "Repeat one"');
      const beforeReplay = await js('state.activePlaybackRequestId');
      await js('playback.seek(player.duration - 0.13)');
      await when(`state.playing && state.currentSong.title === "Beta" && state.activePlaybackRequestId !== "${beforeReplay}" && player.currentTime < 2`);
      await click('#reactView [data-action="next"]');
      await playing('Gamma #1');
      await click('#reactView [data-action="previous"]');
      await playing('Beta');
      for (const [control, enabled] of [['#reactView', false], ['#reactPlayer', true], ['#reactView', false]]) {
        await click(`${control} [data-action=repeat]`);
        const label = enabled ? 'Repeat one' : 'Repeat off';
        const selector = `#reactPlayer [data-action=repeat], #reactView [data-action=repeat]`;
        await when(`[...document.querySelectorAll(${JSON.stringify(selector)})].every(button =>
          button.ariaLabel === '${label}' && button.ariaPressed === '${enabled}' && button.classList.contains('active') === ${enabled})`);
        assert.equal(await js('state.queue.repeat'), enabled ? 'one' : 'off');
        await until(() => saved().autoReplay === enabled, 'Auto Replay toggle was not persisted');
      }
      await js('playback.seek(player.duration - 0.13)');
      await playing('Gamma #1');
      const lastTrack = await js('state.activePlaybackRequestId');
      await click('#reactView [data-action="next"]');
      assert.equal(await js(`!player.paused && state.activePlaybackRequestId === ${JSON.stringify(lastTrack)}`), true);
      await js('playback.seek(player.duration - 0.13)');
      await when('player.ended && !state.playing && state.playbackStatus === "ended"');

      const low = artwork('forest');
      const high = artwork('ocean');
      const providerCover = 'https://lh3.googleusercontent.com/album=w120-h120-l90-rj';
      const cover = JSON.stringify({ thumbnail: providerCover, thumbnailLarge: providerCover });
      const sources = await js(`[artUrl(${cover}), artUrl(${cover}, { size: 'compact' }),
        artUrl(${cover}, { card: true }), artworkSources(${cover}).high]`);
      assert.deepEqual(sources, [120, 120, 440, 1080].map(size => providerCover.replace('w120-h120', `w${size}-h${size}`)));
      const slow = { title: 'Slow track', source: 'youtube-music', videoId: 'player00001', thumbnail: artwork('amber') };
      const fast = { title: 'Fast track', source: 'youtube-music', videoId: 'player00002', thumbnail: low, thumbnailLarge: high };
      await js(`playSong(${JSON.stringify(slow)})`);
      await present('#reactView .buffering-indicator');
      await when('miniArtist.textContent === "Preparing playback…"');
      await until(() => requests.length === 1, 'First playback request');
      await js(`playSong(${JSON.stringify(fast)})`);
      await until(() => requests.length === 2, 'Second playback request');
      requests[1].resolve({ type: 'cache-file', path: path.join(fixtures, 'Beta.mp3') });
      await playing(fast.title);
      await until(() => cancellations.includes(requests[0].requestId), 'Obsolete playback request was not cancelled');
      await present('#reactPanel [data-lyric-index="0"]');
      requests[0].resolve({ type: 'cache-file', path: path.join(fixtures, 'Alpha.mp3') });
      await wait(80);
      assert.equal(await js('player.currentSrc.endsWith("/Beta.mp3") && miniTitle.textContent === "Fast track"'), true);
      await when(`document.querySelector('.hero-art').src === "${high}" && miniArt.src === "${low}"`);
      await range('#heroSeek', 5);
      await present('#reactPanel [data-lyric-index="1"].active');

      const beforeFallback = await js('[player.currentTime, playerPauses, player.currentSrc]');
      for (const [name, host, selector] of [['player', '#reactPlayer', '#miniPlayer'], ['now', '#reactView', '.now-playing']]) {
        await js(`window.readPlayer = ui.${name}.track.getSnapshot;
          ui.${name}.track.getSnapshot = () => { throw new Error('Injected player failure'); };
          toggleMute();`);
        await present(`${host} [data-retry-view]`);
        await when('progress.subscriptionCount === 1');
        await js(`ui.${name}.track.getSnapshot = readPlayer; void 0;`);
        await click(`${host} [data-retry-view]`);
        await present(`${host} ${selector}`);
        await when('progress.subscriptionCount === 2');
      }
      for (const width of [1280, 820]) {
        await setViewport(width);
        for (const theme of ['light', 'oled', 'dark']) {
          await collapseNow();
          await js(`settingsActions.setTheme('${theme}')`);
          await when(`document.documentElement.dataset.theme === '${theme}'`);
          await js(`(() => {
            getComputedStyle(document.body).color;
            return Promise.allSettled(document.body.getAnimations()
              .filter(animation => animation.transitionProperty === 'color').map(animation => animation.finished));
          })()`);
          const geometry = selectors => js(`${JSON.stringify(selectors)}.map(selector => {
            const node = document.querySelector(selector);
            const { width, height } = node.getBoundingClientRect();
            const style = getComputedStyle(node);
            return [style.display, width, height, style.color, style.padding];
          })`);
          const compact = ['.player-bar', '.mini-track', '.player-controls', '.player-actions'];
          const expectedCompact = await geometry(compact);
          assert.ok(expectedCompact.every(([, w, h]) => w > 0 && w <= width && h > 0));
          assert.deepEqual(await js(`[...document.querySelectorAll('.player-bar button, .player-bar input')].filter(node => {
            const { left, top, width, height } = node.getBoundingClientRect();
            return !node.contains(document.elementFromPoint(left + width / 2, top + height / 2));
          }).map(node => node.ariaLabel)`), []);
          await openNow();
          await wait(120);
          const expanded = ['.workspace', '.view-root', '.now-playing', '.now-center', '.now-copy', '.hero-art', '.hero-transport', '.expanded-volume'];
          const expectedExpanded = await geometry(expanded);
          assert.ok(expectedExpanded.every(([, w, h]) => w > 0 && w <= width && h > 0));
          await collapseNow();
          assert.deepEqual(await geometry(compact), expectedCompact, `Compact at ${width} ${theme}`);
          await openNow();
          await wait(120);
          assert.deepEqual(await geometry(expanded), expectedExpanded, `Expanded at ${width} ${theme}`);
        }
      }
      assert.equal(await js(`player === playerBefore && !player.paused && player.currentTime > ${beforeFallback[0]} &&
        playerPauses === ${beforeFallback[1]} && player.currentSrc === ${JSON.stringify(beforeFallback[2])}`), true);
      assert.equal(requests.length, 2);
      assert.equal(lyricRequests, 1);
      await collapseNow();
      await js('document.activeElement.blur(); document.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }))');
      await when('player.paused && playButton.ariaLabel === "Play"');

      await click('#playButton');
      await playing(fast.title);
      const [time, source, pauses] = await js('[player.currentTime, player.currentSrc, playerPauses]');
      await setViewport(640, 540);
      for (const scroll of [120, 180]) {
        await route('settings');
        await present(`#reactView .settings-list`);
        await js(`viewRoot.scrollTop = ${scroll}`);
        assert.equal(await js('viewRoot.scrollTop'), scroll);
        await click('#miniPlayer');
        await present(`#reactView .now-playing`);
        assert.equal(await js('viewRoot.scrollTop'), 0);
        await click('[data-collapse-now]');
        await present(`#reactView .settings-list`);
        await when(`viewRoot.scrollTop === ${scroll}`);
        await click('#miniPlayer');
        await present(`#reactView .now-playing`);
        for (const type of ['keyDown', 'keyUp']) web.sendInputEvent({ type, keyCode: 'K', modifiers: ['control'] });
        await when('state.currentView === "search" && document.activeElement === globalSearch && globalSearch.offsetWidth > 0');
      }
      assert.equal(await js('player === playerBefore && !player.paused'), true);
      assert.equal(await js('player.currentSrc'), source);
      assert.equal(await js('playerPauses'), pauses);
      assert.ok(await js('player.currentTime') > time);

      await js("playSong({ title: 'Unavailable fixture', source: 'local', path: state.songs[0].path + '.missing' })");
      await when('state.playbackStatus === "error"');
      await openNow();
      await present('#reactView .playback-error');
      assert.equal(await js('miniArtist.textContent === document.querySelector(".playback-error").textContent'), true);
      console.log('Player navigation, controls, progress isolation, ordering, stale requests, lyrics, recovery and layouts passed');
      app.quit();
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
  });
});

require('../main.js');
