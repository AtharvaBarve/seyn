function playlistSort(web) {
  const js = expr => web.executeJavaScript(expr, true);
  const mouse = (type, point, extra = {}) => web.debugger.sendCommand('Input.dispatchMouseEvent', { type, ...point, ...extra });
  async function point(index) {
    return js(`(() => {
      const box = document.querySelector('[data-track-index="${index}"] img').getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    })()`);
  }
  return {
    async keyboard(index, offset) {
      await js(`document.querySelector('[data-track-index="${index}"] [data-play]').focus()`);
      for (const type of ['keyDown', 'keyUp']) web.sendInputEvent({ type, keyCode: offset < 0 ? 'Up' : 'Down', modifiers: ['alt'] });
    },
    async lift(index) {
      const from = await point(index);
      await mouse('mousePressed', from, { button: 'left', buttons: 1, clickCount: 1 });
      await mouse('mouseMoved', { x: from.x, y: from.y + 8 }, { buttons: 1 });
    },
    async release(point) { await mouse('mouseReleased', point, { button: 'left', clickCount: 1 }); },
    point, mouse,
  };
}
module.exports = playlistSort;
