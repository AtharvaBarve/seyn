const test = require('node:test');
const assert = require('node:assert/strict');
const { registerWindowControls } = require('../src/main/ipc/windowControls');

function fixture() {
  let handler;
  let maximized = false;
  const frame = { url: 'file:///seyn/index.html' };
  const contents = { mainFrame: frame };
  const calls = [];
  const win = {
    webContents: contents,
    isDestroyed: () => false,
    isMaximizable: () => true,
    isFullScreen: () => false,
    isMaximized: () => maximized,
    maximize() { maximized = true; },
    unmaximize() { maximized = false; },
    minimize: () => calls.push('minimize'),
    close: () => calls.push('close'),
  };
  registerWindowControls({ handle: (_, fn) => { handler = fn; } }, () => win, frame.url);
  const event = { sender: contents, senderFrame: frame };
  return { handler, win, event, calls };
}

test('window actions reflect the native maximize state', () => {
  const { handler, win, event, calls } = fixture();
  assert.equal(handler(event, 'state'), false);
  handler(event, 'toggle-maximize');
  assert.equal(handler(event, 'state'), true);
  handler(event, 'toggle-maximize');
  assert.equal(handler(event, 'state'), false);
  win.isFullScreen = () => true;
  handler(event, 'toggle-maximize');
  assert.equal(handler(event, 'state'), false);
  handler(event, 'minimize');
  handler(event, 'close');
  assert.deepEqual(calls, ['minimize', 'close']);
});

test('window actions reject other windows, subframes, pages and unknown commands', () => {
  const { handler, event, calls } = fixture();
  handler({ ...event, sender: {} }, 'close');
  handler({ ...event, senderFrame: { ...event.senderFrame } }, 'close');
  handler(event, 'destroy');
  event.senderFrame.url = 'https://example.com';
  handler(event, 'close');
  assert.deepEqual(calls, []);
});
