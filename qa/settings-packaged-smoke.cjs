// Run with Node 24 and pass the Linux executable, audio fixture directory, and optional launch flags.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');

async function until(read, message, attempts = 300) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const result = await read();
    if (result) return result;
    await wait(25);
  }
  throw new Error(message);
}

async function run() {
  const [executable, fixtures, ...flags] = process.argv.slice(2);
  const testPlaylists = flags.includes('--qa-playlists');
  const launchFlags = flags.filter((flag) => flag !== '--qa-playlists');
  const nativeTitleBar = launchFlags.includes('--seyn-native-title-bar');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'seyn-packaged-'));
  fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({
    musicFolder: path.resolve(fixtures), volume: 0.05,
  }));
  const args = [`--user-data-dir=${profile}`, '--remote-debugging-port=0', ...launchFlags];
  const env = { ...process.env, APPIMAGE_EXTRACT_AND_RUN: '1' };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(path.resolve(executable), args, { env, stdio: ['ignore', 'ignore', 'pipe'] });
  let log = '';
  child.stderr.on('data', (chunk) => { log = (log + chunk).slice(-16000); });
  let socket;
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    const port = await until(() => {
      if (fs.existsSync(portFile)) return fs.readFileSync(portFile, 'utf8').match(/^\d+/)?.[0];
      assert.equal(child.exitCode, null, 'The packaged app exited before starting its smoke endpoint');
      return null;
    }, 'The packaged app did not start its local smoke endpoint', 1200);
    const page = await until(async () => {
      const pages = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
      return pages.find((candidate) => candidate.type === 'page' && candidate.url.startsWith('file:'));
    }, 'The packaged app did not open its local HTML entry');
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await once(socket, 'open');
    let nextId = 0;
    async function call(method, params = {}) {
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        function receive(event) {
          const response = JSON.parse(event.data);
          if (response.id !== id) return;
          clearTimeout(timeout);
          socket.removeEventListener('message', receive);
          if (response.error) reject(new Error(response.error.message)); else resolve(response.result);
        }
        const timeout = setTimeout(() => {
          socket.removeEventListener('message', receive);
          reject(new Error(`Timed out waiting for ${method}`));
        }, 5000);
        socket.addEventListener('message', receive);
        socket.send(JSON.stringify({ id, method, params }));
      });
    }
    async function js(expression) {
      const evaluation = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (evaluation.exceptionDetails) throw new Error(evaluation.exceptionDetails.exception?.description);
      return evaluation.result.value;
    }
    const click = (selector) => js(`document.querySelector(${JSON.stringify(selector)}).click()`);
    await until(() => js('!!document.querySelector(".home-view")'), 'Packaged Home did not render');
    assert.equal(await js('typeof require === "undefined" && typeof process === "undefined"'), true);
    assert.equal(await js(`(() => {
      const script = document.createElement("script");
      script.textContent = "window.inlineScriptRan = true";
      document.head.append(script);
      return window.inlineScriptRan === undefined;
    })()`), true);
    if (nativeTitleBar) {
      assert.equal(await js('document.querySelector(".window-titlebar").hidden'), true);
      assert.equal(await js('window.seynWindow.state()'), null);
    } else {
      await until(() => js('!document.querySelector(".window-titlebar").hidden'), 'Packaged title bar unavailable');
      const maximized = await js('window.seynWindow.state()');
      await click('[data-window="toggleMaximize"]');
      await until(async () => await js('window.seynWindow.state()') === !maximized, 'Title-bar maximize did not toggle');
      await until(() => js(`document.querySelector('[data-window="toggleMaximize"]').title === '${maximized ? 'Maximize window' : 'Restore window'}'`), 'Title bar did not update');
    }
    await js(`playSong({
      id: 'packaged', title: 'Packaged audio', source: 'local',
      path: ${JSON.stringify(path.resolve(fixtures, 'Alpha.mp3'))},
      artwork: new URL('prototype/assets/ocean.svg', location.href).href,
    })`);
    await until(() => js('state.playing && player.currentTime > 0.2'), 'Packaged local playback failed');
    await until(() => js(`state.palette?.fallback === false &&
      getComputedStyle(document.documentElement).getPropertyValue('--artwork-source').trim() === state.palette.source`),
      'Packaged dynamic artwork palette failed');
    const artworkAccent = await js('getComputedStyle(document.documentElement).getPropertyValue("--primary")');
    await js('window.audioBeforeSettings = player');
    const position = await js('player.currentTime');
    await click('.nav-item[data-route="settings"]');
    await until(() => js('!!document.querySelector("#reactView .settings-list")'), 'Packaged React Settings did not mount');
    await js(`themeSelect.value = 'light'; themeSelect.dispatchEvent(new Event('change', { bubbles: true }))`);
    await until(() => js('window.electronAPI.getSettings().then(settings => settings.theme === "light")'),
      'Packaged Settings did not save');
    assert.equal(await js('document.documentElement.dataset.theme'), 'light');
    assert.notEqual(await js('getComputedStyle(document.documentElement).getPropertyValue("--primary")'), artworkAccent);
    if (testPlaylists) {
      await click('.nav-item[data-route="playlists"]');
      await until(() => js('!!document.querySelector("#reactView [data-new-playlist]")'), 'Packaged React Playlists did not mount');
      await click('[data-new-playlist]');
      await js('playlistName.value = "Packaged playlist"; playlistName.form.requestSubmit()');
      await until(() => js('!!document.querySelector("#reactView [data-open-playlist]")'), 'Packaged playlist was not created');
      await click('#reactView [data-open-playlist]');
      await until(() => js('!!document.querySelector("#reactView .playlist-detail")'), 'Packaged detail did not mount');
      await click('[data-delete-playlist]');
      await click('[data-confirm-delete]');
      await until(() => js('window.electronAPI.getSettings().then(settings => settings.playlists.length === 0)'),
        'Packaged playlist deletion did not persist');
    }
    await call('Emulation.setDeviceMetricsOverride', { width: 820, height: 680, deviceScaleFactor: 1, mobile: false });
    await until(() => js('innerWidth === 820 && compactContext.matches'), 'Compact viewport did not settle');
    await js('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await click('#playerQueue');
    assert.equal(await js('document.querySelector(".workspace").inert'), true);
    await click('#closeContextPanel');
    assert.equal(await js('document.querySelector(".workspace").inert'), false);
    assert.equal(await js(`player === audioBeforeSettings && !player.paused && player.currentTime >= ${position}`), true);
    await call('Runtime.evaluate', { expression: 'setTimeout(() => window.close(), 10)' });
    console.log(`Packaged ${testPlaylists ? 'Settings and Playlists' : 'Settings'} passed (${nativeTitleBar ? 'native title bar' : 'custom title bar'})`);
  } catch (error) {
    console.error(log);
    throw error;
  } finally {
    socket?.close();
    if (child.exitCode === null) child.kill();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
