const SETTINGS_SCHEMA_VERSION = 1;

const DEFAULT_SETTINGS = Object.freeze({
  schemaVersion: SETTINGS_SCHEMA_VERSION,
  musicFolder: '',
  volume: 0.8,
  liked: [],
  likedSongs: [],
  history: [],
  playlists: [],
  playCounts: {},
  autoReplay: false,
  syncLyrics: true,
  theme: 'dark',
  appearanceStyle: 'seyn',
});

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeSettings(input = {}) {
  const source = isPlainObject(input) ? input : {};
  const volume = Number(source.volume);

  return {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    musicFolder: typeof source.musicFolder === 'string' ? source.musicFolder : DEFAULT_SETTINGS.musicFolder,
    volume: Number.isFinite(volume) ? clamp(volume, 0, 1) : DEFAULT_SETTINGS.volume,
    liked: Array.isArray(source.liked) ? source.liked.filter((item) => typeof item === 'string') : [],
    likedSongs: Array.isArray(source.likedSongs) ? source.likedSongs.filter(isPlainObject) : [],
    history: Array.isArray(source.history) ? source.history.filter(isPlainObject) : [],
    playlists: Array.isArray(source.playlists) ? source.playlists.filter(isPlainObject) : [],
    playCounts: isPlainObject(source.playCounts) ? source.playCounts : {},
    autoReplay: Boolean(source.autoReplay),
    syncLyrics: source.syncLyrics !== false,
    theme: ['dark', 'light', 'oled'].includes(source.theme) ? source.theme : 'dark',
    appearanceStyle: source.appearanceStyle === 'warm' ? 'warm' : DEFAULT_SETTINGS.appearanceStyle,
  };
}

function mergeSettings(current, patch) {
  return normalizeSettings({ ...normalizeSettings(current), ...(isPlainObject(patch) ? patch : {}) });
}

function isSafeVideoId(videoId) {
  return typeof videoId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(videoId);
}

function normalizeSearchSource(source) {
  return source === 'youtube' ? 'youtube' : 'youtube-music';
}

function normalizeRequestId(requestId) {
  return typeof requestId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(requestId)
    ? requestId
    : '';
}

const PLAYBACK_PROVIDER_HOSTS = Object.freeze({
  ytdl: Object.freeze(['googlevideo.com']),
});

function isAllowedPlaybackHost(hostname, providerId) {
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '');
  return (PLAYBACK_PROVIDER_HOSTS[providerId] || []).some((allowed) => (
    host === allowed || host.endsWith(`.${allowed}`)
  ));
}

function validateRemotePlaybackUrl(value, providerId = '') {
  if (typeof value !== 'string' || value.length > 8192) return { valid: false, reason: 'invalid-url' };
  let parsed;
  try {
    parsed = new URL(value);
  } catch (error) {
    return { valid: false, reason: 'invalid-url' };
  }
  if (parsed.protocol !== 'https:') return { valid: false, reason: 'insecure-url' };
  if (!isAllowedPlaybackHost(parsed.hostname, providerId)) return { valid: false, reason: 'origin-not-allowed' };
  return { valid: true, url: parsed.toString() };
}

module.exports = {
  DEFAULT_SETTINGS,
  SETTINGS_SCHEMA_VERSION,
  isPlainObject,
  isSafeVideoId,
  mergeSettings,
  normalizeSearchSource,
  normalizeRequestId,
  normalizeSettings,
  isAllowedPlaybackHost,
  validateRemotePlaybackUrl,
};
