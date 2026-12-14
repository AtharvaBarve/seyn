// Run with Electron and a directory of generated MP3 fixtures.
const { app, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { setTimeout: wait } = require('node:timers/promises');

const fixtures = process.argv[2];
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'seyn-discovery-'));
app.setPath('userData', profile);
fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ musicFolder: fixtures, volume: 0.02 }));
const requests = [];
const cancellations = [];
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel, listener) => {
  if (channel === 'search-youtube') {
    handle(channel, (_event, query, source, id, category) => new Promise((resolve) => {
      requests.push({ query, source, id, category, resolve });
    }));
  } else if (channel === 'cancel-request') {
    // Record cancellation but let the fixture complete late to exercise stale-response guards.
    handle(channel, (event, id) => { cancellations.push(id); return listener(event, id); });
  } else handle(channel, listener);
};

async function until(read, label) {
  for (let i = 0; i < 300; i++) {
    const value = await read();
    if (value) return value;
    await wait(10);
  }
  throw new Error(label);
}

app.once('browser-window-created', (_, win) => {
  const web = win.webContents;
  const js = expression => web.executeJavaScript(expression, true);
  const click = selector => js(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const present = selector => until(() => js(`!!document.querySelector(${JSON.stringify(selector)})`), selector);
  const navigateTo = (route) => click(`.nav-item[data-route="${route}"]`);
  const input = (query, submit = true) => js(`globalSearch.value = ${JSON.stringify(query)};
    globalSearch.dispatchEvent(new Event('input', { bubbles: true }));
    if (${submit}) globalSearch.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));`);
  const rows = (host = '#reactView') => js(`[...document.querySelectorAll('${host} .track-copy strong')].map(node => node.textContent)`);
  const shelf = () => js('[...document.querySelectorAll("#reactView .art-strip strong")].map(node => node.textContent)');
  const queue = () => js('state.queue.items.map(entry => entry.track.title)');
  const request = (query, source = 'youtube-music', occurrence = 1) => until(() =>
    requests.filter(item => item.query === query && item.source === source)[occurrence - 1], `${query} ${source} #${occurrence}`);
  const cancelled = (item) => until(() => cancellations.includes(item.id), `Cancellation missing for ${item.query}`);
  const ok = (item, value) => item.resolve({ ok: true, value });
  const error = (item) => item.resolve({ ok: false, code: 'provider-failed' });
  const text = (selector, expected) => until(() => js(
    `document.querySelector(${JSON.stringify(selector)})?.textContent === ${JSON.stringify(expected)}`), expected);
  const playing = title => until(() => js(`state.playing && state.currentSong.title === "${title}" && state.history[0].title === "${title}"`), title);

  web.once('did-finish-load', async () => {
    try {
      await present('#reactView .home-view');
      const greeting = await js('document.querySelector(".home-greeting").textContent');
      const [alpha, beta, gamma] = await js('state.songs');
      assert.deepEqual(await rows(), [alpha.title, beta.title, gamma.title]);
      await text('#reactView .section-heading h2', 'From your library');
      const indie = await request('indie music discoveries');
      const popular = await request('popular songs');
      assert.equal(indie.category, 'recommendations');
      await click('#reactView .start-actions [data-route="library"]');
      await present('#reactView .track-row');
      await navigateTo('home');
      await present('#reactView .home-view');
      await click('#reactView .start-actions [data-route="search"]');
      await present('#reactView .search-view');
      assert.equal(await js('document.activeElement === globalSearch'), true);
      assert.equal(requests.length, 2);
      ok(indie, [alpha, beta]);
      ok(popular, [alpha, gamma]);

      await input('old');
      await present('#reactView .loading');
      const old = await request('old');
      await input('new', false);
      await text('#reactView .empty strong', 'Search for a song, artist or video');
      await js('globalSearch.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))');
      const fresh = await request('new');
      await cancelled(old);
      ok(fresh, [gamma]);
      await text('#reactView .track-copy strong', gamma.title);
      ok(old, [alpha]);
      await wait(60);
      assert.deepEqual(await rows(), [gamma.title]);

      await input('category');
      const songs = await request('category');
      await click('#reactView [data-category="videos"]');
      const videos = await request('category', 'youtube');
      await cancelled(songs);
      ok(videos, [beta, alpha]);
      await text('#reactView .track-copy strong', beta.title);
      error(songs);
      await wait(60);
      assert.deepEqual(await rows(), [beta.title, alpha.title]);
      assert.equal(await js('document.querySelector("[data-category=videos]").getAttribute("aria-pressed")'), 'true');

      await input('retry');
      error(await request('retry', 'youtube'));
      await present('#reactView .error-state');
      await click('#reactView [data-retry-search]');
      ok(await request('retry', 'youtube', 2), []);
      await text('#reactView .empty strong', 'No results found');
      await input('clear');
      const cleared = await request('clear', 'youtube');
      await click('#clearSearch');
      await cancelled(cleared);
      ok(cleared, [gamma]);
      await text('#reactView .empty strong', 'Search for a song, artist or video');

      await click('#reactView [data-category="songs"]');
      await input('actions');
      ok(await request('actions'), [beta, alpha, gamma]);
      await text('#reactView .track-copy strong', beta.title);
      await click('#reactView [data-like]');
      await present('#reactView [data-like].liked');
      await click('#reactView [data-add-playlist]');
      await js('playlistName.value = "Search mix"; playlistName.form.requestSubmit()');
      assert.equal(await js('state.playlists[0].songs[0].title'), beta.title);
      await click('#reactView [data-play]');
      await playing(beta.title);
      assert.deepEqual(await queue(), [beta.title, alpha.title, gamma.title]);
      await navigateTo('likes');
      await text('#reactView .track-copy strong', beta.title);

      await navigateTo('home');
      await present('#reactView .home-view');
      assert.equal(await js('document.querySelector(".home-greeting").textContent'), greeting);
      assert.deepEqual(await shelf(), [beta.title]);
      assert.deepEqual(await rows(), [alpha.title, gamma.title]);
      await text('#reactView .content-section:nth-of-type(2) h2', 'Made for you');
      await click('#reactView .content-section .list [data-play]');
      await playing(alpha.title);
      assert.deepEqual(await queue(), [alpha.title, gamma.title]);
      assert.deepEqual(await shelf(), [alpha.title, beta.title]);
      const art = pathToFileURL(path.join(__dirname, '../prototype/assets/ocean.svg')).href;
      await js(`upgradeSavedArtwork({ ...state.currentSong, thumbnailMedium: ${JSON.stringify(art)} })`);
      await until(() => js(`document.querySelector('#reactView .art-card img')?.src === ${JSON.stringify(art)}`), 'Enriched card artwork');
      await js('document.querySelectorAll("#reactView .art-card")[1].click()');
      await playing(beta.title);
      assert.deepEqual(await queue(), [alpha.title, beta.title]);
      await click('#reactView [data-route="history"]');
      await text('#reactView h1', 'History');
      await navigateTo('home');
      await present('#reactView .home-view');
      await click('#reactView [data-route="search"]');
      await text('#reactView .track-copy strong', beta.title);

      const callsBefore = requests.length;
      await js(`window.discoveryProbe = { audio: player, source: player.currentSrc, time: player.currentTime, pauses: 0, renders: 0, reads: 0 };
        player.addEventListener('pause', () => discoveryProbe.pauses++);
        window.originalViews = SeynReactViews;
        window.probedViews = { ...originalViews };
        for (const name of ['mountHome', 'mountSearch']) {
          probedViews[name] = (container, props) => originalViews[name](container, {
            ...props,
            artUrl(...args) { discoveryProbe.renders++; return props.artUrl(...args); },
            getSnapshot() { discoveryProbe.reads++; return props.getSnapshot(); },
          });
        }
        window.SeynReactViews = probedViews; void 0;`);
      for (const [route, css, mount, expected] of [
        ['search', '.search-view', 'mountSearch', [beta.title, alpha.title, gamma.title]],
        ['home', '.home-view', 'mountHome', [alpha.title, gamma.title]],
      ]) {
        await navigateTo(route);
        await js(`setReactRouteMode('${route}', 'legacy'); setReactRouteMode('${route}', 'react');`);
        await present(`#reactView ${css} .track-row`);
        await wait(60);
        const counters = () => js('[discoveryProbe.reads, discoveryProbe.renders]');
        const before = await counters();
        await js('for (let i = 0; i < 20; i++) player.dispatchEvent(new Event("timeupdate"))');
        await wait(80);
        assert.deepEqual(await counters(), before);

        await js(`setReactRouteMode('${route}', 'legacy');
          window.SeynReactViews = { ...originalViews, ${mount}(host, props) {
            return originalViews.${mount}(host, { ...props, getSnapshot() { throw new Error('Injected view failure'); } });
          } };
          setReactRouteMode('${route}', 'react');`);
        await present(`#legacyView ${css} .track-row`);
        assert.deepEqual(await rows('#legacyView'), expected);
        await js(`window.SeynReactViews = probedViews; setReactRouteMode('${route}', 'react');`);
        await present(`#reactView ${css} .track-row`);
        assert.deepEqual(await rows(), expected);
      }
      assert.equal(requests.length, callsBefore);
      assert.equal(await js('player === discoveryProbe.audio && !player.paused && player.currentSrc === discoveryProbe.source && player.currentTime > discoveryProbe.time && discoveryProbe.pauses === 0'), true);

      web.debugger.attach('1.3');
      for (const width of [1280, 820]) {
        await web.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width, height: 720, deviceScaleFactor: 1, mobile: false });
        for (const theme of ['light', 'oled', 'dark']) {
          await js(`settingsActions.setTheme('${theme}')`);
          for (const [route, selector] of [['home', '.art-strip'], ['search', '.category-tabs']]) {
            await navigateTo(route);
            await present(`#reactView ${selector}`);
            const style = (host) => js(`(() => {
              const node = document.querySelector('${host} ${selector}');
              const style = getComputedStyle(node);
              return [document.documentElement.dataset.theme, style.display, style.overflowX,
                style.gridAutoFlow, node.getBoundingClientRect().width];
            })()`);
            const reactStyle = await style('#reactView');
            assert.equal(reactStyle[0], theme);
            await js(`setReactRouteMode('${route}', 'legacy')`);
            assert.deepEqual(await style('#legacyView'), reactStyle);
            await js(`setReactRouteMode('${route}', 'react')`);
          }
        }
      }
      assert.equal(requests.length, callsBefore);
      assert.equal(requests.filter(({ category }) => category === 'recommendations').length, 2);
      console.log('Search and Home interactions, request lifecycle, playback, fallbacks and layouts passed');
      app.quit();
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
  });
});

require('../main.js');
