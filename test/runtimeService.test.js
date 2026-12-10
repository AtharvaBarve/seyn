const test = require('node:test');
const assert = require('node:assert/strict');
const { getExecutableCandidates } = require('../src/main/services/runtimeService');

test('runtime executable candidates are platform-aware', () => {
  assert.deepEqual(getExecutableCandidates('python', 'win32', {}), ['python', 'py', 'python3']);
  assert.deepEqual(getExecutableCandidates('python', 'linux', {}), ['python3', 'python']);
  assert.deepEqual(getExecutableCandidates('yt-dlp', 'win32', {}), ['yt-dlp.exe', 'yt-dlp']);
});

test('runtime executable environment overrides take precedence', () => {
  assert.deepEqual(
    getExecutableCandidates('ffmpeg', 'linux', { SEYN_FFMPEG: '/opt/tools/ffmpeg' }),
    ['/opt/tools/ffmpeg'],
  );
});
