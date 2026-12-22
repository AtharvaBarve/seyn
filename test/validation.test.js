const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isSafeVideoId,
  mergeSettings,
  normalizeRequestId,
  normalizeSettings,
  validateRemotePlaybackUrl,
} = require('../src/shared/validation');
const { validatePlaybackSource } = require('../src/main/providers/playbackSourceValidation');
const { classifyPlaybackError, shouldRetrySource } = require('../src/shared/playbackPolicy');

test('normalizes settings and clamps volume', () => {
  const settings = normalizeSettings({ volume: 4, theme: 'unknown', liked: [1, 'abc'] });
  assert.equal(settings.volume, 1);
  assert.equal(settings.theme, 'dark');
  assert.equal(settings.appearanceStyle, 'seyn');
  assert.deepEqual(settings.liked, ['abc']);
  assert.equal(settings.schemaVersion, 1);
  assert.equal(normalizeSettings({ theme: 'oled' }).theme, 'oled');
  assert.equal(normalizeSettings({ appearanceStyle: 'unknown' }).appearanceStyle, 'seyn');
});

test('merges only supported settings fields', () => {
  const settings = mergeSettings({ volume: 0.5 }, { volume: 0.25, unknown: 'ignored' });
  assert.equal(settings.volume, 0.25);
  assert.equal(settings.unknown, undefined);
});

test('merges appearance style and color mode independently', () => {
  const warm = mergeSettings({ theme: 'oled' }, { appearanceStyle: 'warm' });
  assert.equal(warm.appearanceStyle, 'warm');
  assert.equal(warm.theme, 'oled');
  assert.equal(mergeSettings(warm, { theme: 'light' }).appearanceStyle, 'warm');
});

test('validates YouTube video IDs', () => {
  assert.equal(isSafeVideoId('dQw4w9WgXcQ'), true);
  assert.equal(isSafeVideoId('../settings.json'), false);
  assert.equal(isSafeVideoId(''), false);
});

test('normalizes request ids before they cross IPC boundaries', () => {
  assert.equal(normalizeRequestId('playback-123_4'), 'playback-123_4');
  assert.equal(normalizeRequestId('../outside-cache'), '');
  assert.equal(normalizeRequestId(''), '');
});

test('accepts only HTTPS media from the ytdl provider origin', () => {
  assert.equal(validateRemotePlaybackUrl('https://r1---sn.googlevideo.com/audio', 'ytdl').valid, true);
  assert.equal(validateRemotePlaybackUrl('http://r1---sn.googlevideo.com/audio', 'ytdl').reason, 'insecure-url');
  assert.equal(validateRemotePlaybackUrl('https://evil.example/audio', 'ytdl').reason, 'origin-not-allowed');
});

test('validates playback source capabilities and strips untrusted fields', () => {
  assert.deepEqual(validatePlaybackSource({
    type: 'http-stream',
    url: 'https://r1---sn.googlevideo.com/audio',
    mimeType: 'audio/webm',
    providerId: 'ytdl',
    secret: 'not-forwarded',
  }, { directStream: true }), {
    type: 'http-stream',
    url: 'https://r1---sn.googlevideo.com/audio',
    mimeType: 'audio/webm',
    providerId: 'ytdl',
  });
  assert.throws(() => validatePlaybackSource({
    type: 'http-stream',
    url: 'https://evil.example/audio',
    providerId: 'ytdl',
  }, { directStream: true }), /origin-not-allowed/);
});

test('classifies playback errors without exposing raw media URLs', () => {
  assert.equal(classifyPlaybackError({ code: 'network' }), 'network unavailable');
  assert.equal(classifyPlaybackError({ code: 'format-unavailable' }), 'unsupported media format');
  assert.equal(classifyPlaybackError({ code: 'timeout' }), 'playback timed out');
  assert.equal(classifyPlaybackError({ code: 'cancelled' }), 'cancelled');
  assert.equal(classifyPlaybackError(new Error('HTTP 403'), { sourceType: 'direct-stream', mediaError: true }), 'playback source expired');
});

test('source recovery is bounded and rejects stale requests', () => {
  assert.equal(shouldRetrySource({ requestToken: 3, currentToken: 3, sourceType: 'direct-stream', attempts: 0 }), true);
  assert.equal(shouldRetrySource({ requestToken: 3, currentToken: 3, sourceType: 'direct-stream', attempts: 1 }), false);
  assert.equal(shouldRetrySource({ requestToken: 2, currentToken: 3, sourceType: 'direct-stream', attempts: 0 }), false);
  assert.equal(shouldRetrySource({ requestToken: 3, currentToken: 3, sourceType: 'completed-file', attempts: 0 }), false);
});
