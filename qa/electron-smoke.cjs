// Run with electron qa/electron-smoke.cjs <directory of three generated MP3s>
// The last fixture must have a # in its filename. Never point at a personal library.
const { app } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { setTimeout: wait } = require('node:timers/promises')
const profile = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'seyn-check-'))
app.setPath('userData', profile)
const folder = path.resolve(process.argv[2])
const log = (...values) => console.log('CHECK', ...values)
log(profile)
app.once('browser-window-created', (_, win) => {
  const web = win.webContents
  const js = async expression => {
    try { return await web.executeJavaScript(expression, true) }
    catch (error) { throw new Error(`Renderer evaluation failed: ${expression}`, { cause: error }) }
  }
  const click = async selector => {
    const node = 'document.querySelector(' + JSON.stringify(selector) + ')'
    await until('!!' + node)
    await js(node + '.click()')
  }
  const route = async name => {
    await click('.nav-item[data-route=' + name + ']')
    await until('!!document.querySelector("#viewRoot .view")')
  }
  async function until(expression) {
    for (let i = 0; i < 200; i++) {
      if (await js(expression)) return
      await wait(30)
    }
    throw Error(expression)
  }
  async function shot(name) {
    await wait(600)
    fs.writeFileSync(path.join(profile, name + '.png'), (await web.capturePage()).toPNG())
  }
  web.once('did-finish-load', async () => {
    try {
      await until('!!document.querySelector("h1")')
      await until(`(() => {
        const canvases = document.querySelectorAll('.starfield canvas')
        const canvas = canvases[0]
        if (canvases.length !== 1 || canvas.width <= 1 || canvas.height <= 1) return false
        const field = canvas.getBoundingClientRect()
        return ['.sidebar', '.workspace', '.player-bar'].every(selector => {
          const region = document.querySelector(selector).getBoundingClientRect()
          return field.left <= region.left && field.right >= region.right &&
            field.top <= region.top && field.bottom >= region.bottom
        })
      })()`)
      await js('window.startupStarfield = document.querySelector(".starfield canvas")')
      log('startup', process.uptime())
      await shot('home')
      for (const name of ['search', 'library', 'playlists', 'likes', 'history', 'settings']) {
        await route(name)
        await until(`!!document.querySelector('.nav-item.active[data-route="${name}"]')`)
        assert.ok(await js('document.querySelector(".starfield canvas") === window.startupStarfield'))
      }
      await until('!!document.querySelector("#themeSelect")')
      for (const mode of ['light','oled','dark']) {
        await js("themeSelect.value='"+mode+"';themeSelect.dispatchEvent(new Event('change',{bubbles:true}))")
        await until(`document.documentElement.dataset.theme === ${JSON.stringify(mode)}`)
        if (mode === 'light') await shot(mode)
      }
      await js('api.setSettings(' + JSON.stringify({ musicFolder: folder, volume: 0.02 }) + ')')
      await js('api.getLocalSongs().then(s=>{publishState({songs:s}); playback.volume(.02)})')
      await route('library')
      await shot('library')
      assert.ok(await js("document.querySelector('.track-row img').naturalWidth > 0"))
      assert.ok(await js("document.querySelector('.track-row button[data-play]') !== null"))
      await click('[data-play]')
      await until('state.playing')
      await js("seek.value=15;seek.dispatchEvent(new Event('input', { bubbles: true }))")
      const position = await js('player.currentTime')
      await click('#miniPlayer')
      await click('.hero-transport [data-action=toggle]')
      await shot('pause')
      const label = await js("document.querySelector('.hero-transport .play-button').ariaLabel")
      log('position', position, label)
      assert.ok(Math.abs(position - 15) < 0.5)
      assert.equal(label, 'Play')
      await route('library')
      await js("document.querySelectorAll('[data-play]')[2].click()")
      await until('state.playing && player.currentSrc.includes("%23")')
      for (let i=0; i<5; i++) {
        await js("for(let i=0;i<20;i++)document.querySelectorAll('[data-play]')[i%2].click()")
        await until('state.playing && state.queue.current().track.id === state.songs[1].id && player.currentSrc === new URL(state.songs[1].path,location.href).href')
      }
      log('100 selections passed')
      await click('#playerQueue')
      await shot('queue')
      assert.equal(await js("document.querySelectorAll('.queue-row:not(.current)').length"), 1)
      await js("playSong({source:'local',path:state.songs[0].path+'.missing',title:'Missing'})")
      await until('state.playbackStatus === "error"')
      assert.equal(await js("state.history.some(s=>s.title==='Missing')"), false)
      await route('playlists')
      await click('[data-new-playlist]')
      await until('!!document.querySelector("dialog[open] input")')
      await shot('create')
      await js("const input=document.querySelector('dialog[open] input');input.value='Mix';input.dispatchEvent(new Event('input',{bubbles:true}));input.form.requestSubmit()")
      await until('state.playlists.length === 1')
      await route('library')
      for (const i of [0,1]) {
        await js("document.querySelectorAll('[data-add-playlist]')[" + i + "].click()")
        await click('dialog[open] [data-pick-playlist]')
      }
      await route('playlists')
      await click('[data-open-playlist]')
      await click('[data-playlist-down="0"]')
      await shot('mix')
      assert.ok(await js(`!document.querySelector('.workspace').inert &&
        (contextPanel.inert || document.querySelector('.playlist-actions').getBoundingClientRect().right <=
          contextPanel.getBoundingClientRect().left)`))
      assert.equal(await js('api.getSettings().then(s=>s.playlists[0].songs[0].title)'), 'Beta')
      await click('[data-playlist-remove="1"]')
      await click('[data-playlist-back]')
      await click('[data-open-playlist]')
      await click('[data-delete-playlist]')
      await click('[data-confirm-delete]')
      assert.equal(await js('state.playlists.length'), 0)
      log('playlist passed')
      fs.mkdirSync(path.join(profile, 'cache'), { recursive: true })
      fs.copyFileSync(await js('state.songs[0].path'), path.join(profile, 'cache/audit000001.mp3'))
      const fixture = { title: 'Ocean', artist: 'Seyn fixture', source: 'youtube', videoId: 'audit000001',
        thumbnail: require('node:url').pathToFileURL(path.resolve(__dirname, '../prototype/assets/ocean.svg')).href,
        lyricsLines: [{start:0,text:'First line'}, {start:3,text:'Second line'}] }
      await js('playSong(' + JSON.stringify(fixture) + ')')
      await until('state.playing && player.currentSrc.includes("audit000001")')
      await click('#miniPlayer')
      await click('[data-panel=lyrics]')
      await shot('ocean')
      await until('state.activeLyricIndex === 1')
      log('cache and lyrics passed')
      win.setContentSize(1024,768)
      web.enableDeviceEmulation({screenPosition:'desktop', viewSize:{width:1024,height:768},deviceScaleFactor:1,scale:1})
      await shot('compact')
      log('dimensions', await js('[innerWidth,innerHeight,document.querySelector(".expanded-volume").getBoundingClientRect().bottom]'))
      web.disableDeviceEmulation()
      log('PASS')
      app.quit()
    } catch (error) {
      log('FAIL', error.stack)
      app.exit(1)
    }
  })
})
require('../main.js')
