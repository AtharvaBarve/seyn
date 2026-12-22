const FALLBACK_ART = new URL('runtime-assets/no-cover.svg', location.href).href;
const { SESSION_GREETING, icons, trackKey, artUrl, artworkSources, formatTime, durationSeconds, dedupe, promoteArtwork } =
  window.SeynPresentation.create({ FALLBACK_ART });
const { createStore } = window.SeynStore;
const { createQueueModel } = window.SeynQueueModel;
const { pickSeeds, rankRadioTracks } = window.SeynRecommendations;

const state = {
  currentView: 'home', previousView: 'home', panel: 'lyrics', panelOpen: false,
  currentSong: null, playbackStatus: 'idle', playbackError: '', playing: false,
  position: 0, duration: 0, volume: 0.8, muted: false, theme: 'dark', appearanceStyle: 'seyn', syncLyrics: true,
  autoReplay: false, songs: [], videos: [], searchResults: [], query: '', searchCategory: 'songs',
  searchStatus: 'idle', libraryStatus: 'loading', recommendations: [], similarSongs: [], liked: [], likedSongs: [],
  history: [], historySort: 'first-played', playlists: [], playCounts: {}, selectedPlaylistId: null, lyricsStatus: 'idle', activeLyricIndex: -1,
  similarToken: 0, recommendationKind: null, queue: createQueueModel(), palette: null,
};
const store = createStore(state);
const player = document.getElementById('player');
const api = window.electronAPI;
let lastAudibleVolume = state.volume;
const library = window.SeynLibrary.create({ api, publishState });
const settingsActions = window.SeynSettings.createSettingsActions({
  state, api, trackKey, publish: publishState, persist: saveSettings,
  applyTheme: (mode) => themeController?.applyMode(mode),
  applyAppearanceStyle,
  setVolume: setPlaybackVolume,
  browseFolder: library.browseFolder,
});
const playlists = window.SeynPlaylists.createPlaylistActions({
  getState: store.getState, publish: publishState, persist: saveSettings, trackKey,
});
const playlistViewActions = {
  open: openPlaylist, back: backFromPlaylist, create: () => createPlaylist(), delete: deletePlaylist,
  editTrack: editPlaylistTracks, play: playPlaylistTrack,
  like: (index) => toggleLike(selectedPlaylist()?.songs?.[index]),
  add: (index) => addToPlaylist(selectedPlaylist()?.songs?.[index]),
};
const compactContext = matchMedia('(max-width: 1100px)');
const metadata = window.SeynMetadata.createMetadataController({ api, onMetric: emitPerformanceMetric });
let themeController = null;
let playback;

const historyController = window.SeynHistory.create({ state, publishState, saveSettings, trackKey, playlists, dedupe });
const { sortedHistory, withoutHistoryEntry, upgradeSavedArtwork } = historyController;
const { settingsSnapshot, playlistSnapshot, collectionSnapshots, searchSnapshot, homeSnapshot, queueSnapshot,
  playerControlsSnapshot, compactTrackSnapshot, expandedTrackSnapshot } = window.SeynSnapshots.create({
  store, trackKey, sortedHistory, artUrl, artworkSources,
});
const { refreshRecommendations } = window.SeynRecommendationController.create({
  state, metadata, publishState, trackKey, dedupe, pickSeeds, rankRadioTracks,
});
const { search, setSearchCategory, resetSearch } = window.SeynSearch.create({ state, metadata, publishState });
const lyrics = window.SeynLyrics.create({ state, store, metadata, publishState, trackKey, seek: seconds => playback.seek(seconds) });
const { lyricsSnapshot, lyricCursor, lyricsPanelActions, scrollLyricLine, updateLyricCursor } = lyrics;
function trackReady(song, id) {
  historyController.recordTrack(song, id);
  updateTheme(artUrl(song, { size: 'compact' }));
  void lyrics.fetchLyrics(song);
  if (song.source === 'youtube-music' && state.currentView === 'home') void refreshRecommendations();
}

function emitPerformanceMetric(metric) { const event = { timestamp: new Date().toISOString(), ...metric }; console.info('[seyn-performance]', JSON.stringify(event)); api.emitPerformanceMetric?.(metric); }
function performanceNow() { return window.performance?.now?.() ?? Date.now(); }
function publishState(patch) { store.setState(current => Object.assign(current, patch)); }
function applyAppearanceStyle(style) { document.documentElement.classList.toggle('calendar-preview', style === 'warm'); }
async function saveSettings(patch) {
  try {
    await api.setSettings(patch);
    return true;
  } catch (error) {
    console.warn('[settings] save failed', error);
    publishState({ storageError: 'Couldn’t save this change. Check available disk space and write access to your profile, then try again.' });
    return false;
  }
}
const progress = window.SeynProgress.create({ state, formatTime, durationSeconds });
const { connectProgress, updatePlaybackProgress } = progress;
const playerActions = {
  toggle: () => playback.toggle(), previous: previousTrack, next: () => nextTrack(), shuffle: toggleShuffle,
  repeat: settingsActions.toggleRepeat, mute: toggleMute, panel: (panel, trigger) => navigation.togglePanel(panel, trigger),
  seek(seconds) {
    playback.seek(seconds);
    state.position = player.currentTime || 0;
    updatePlaybackProgress();
    updateLyricCursor();
  },
  volume(value, expanded) {
    if (expanded) setPlaybackVolume(value);
    else settingsActions.setVolume(value);
  },
};
const navigation = window.SeynNavigation.create({ state, publishState, compactContext, refreshRecommendations, player,
  playerActions });
const { navigate, routeReady, closePanel, setPanel } = navigation;
const playerProps = { controls: playerControlsSnapshot, connectProgress, icons, fallbackArt: FALLBACK_ART, actions: playerActions };

function findSong(key) {
  const song = [state.currentSong, ...state.songs, ...state.videos, ...state.searchResults,
    ...state.likedSongs, ...state.history, ...state.recommendations, ...state.similarSongs,
    ...state.playlists.flatMap((p) => p.songs || [])].find((item) => item && trackKey(item) === key);
  return withoutHistoryEntry(song);
}
const trackViewActions = {
  like: (key) => toggleLike(findSong(key)),
  add: (key) => addToPlaylist(findSong(key)),
};

function toggleLike(song) {
  if (!song) return;
  const key = trackKey(song);
  const liked = state.liked.includes(key);
  const patch = {
    liked: liked ? state.liked.filter(id => id !== key) : [...state.liked, key],
    likedSongs: liked ? state.likedSongs.filter(item => trackKey(item) !== key)
      : [...state.likedSongs.filter(item => trackKey(item) !== key), { ...song }],
  };
  publishState(patch);
  saveSettings(patch);
  if (state.currentView === 'home') void refreshRecommendations();
}
function selectedPlaylist() {
  return state.playlists.find((playlist) => playlist.id === state.selectedPlaylistId);
}
function focusPlaylistControl(...selectors) {
  const focus = () => {
    if (state.currentView !== 'playlists') return;
    const container = document.getElementById('viewRoot');
    selectors.map((selector) => container.querySelector(selector)).find(Boolean)?.focus();
  };
  requestAnimationFrame(focus);
}
function openPlaylist(id) {
  playlists.select(id);
}
function backFromPlaylist() {
  const id = state.selectedPlaylistId;
  playlists.select(null);
  focusPlaylistControl(`[data-open-playlist="${CSS.escape(id)}"]`);
}
function editPlaylistTracks(index, offset) {
  const playlist = selectedPlaylist();
  if (!playlist || !playlists.editTracks(playlist.id, index, offset)) return;
  const target = Math.min(index + offset, selectedPlaylist().songs.length - 1);
  focusPlaylistControl(
    offset === 0 ? `[data-playlist-remove="${target}"]` : `[data-track-index="${target}"] [data-play]`,
    '[data-playlist-back]',
  );
}
function playPlaylistTrack(index) {
  const songs = selectedPlaylist()?.songs;
  if (songs?.[index]) playSong(songs[index], songs);
}

function addToPlaylist(song) {
  if (song) createPlaylist(song);
}
function createPlaylist(song = null) {
  const choices = song ? state.playlists.map(({ id, name, songs }) => ({
    id, name, added: songs.some(item => trackKey(item) === trackKey(song)),
  })) : [];
  publishState({ dialog: {
    kind: 'playlist', choices, adding: Boolean(song),
    pick: id => playlists.add(id, song),
    create: name => playlists.create(name, song),
  } });
}

function deletePlaylist() {
  const playlist = selectedPlaylist();
  if (!playlist) return;
  publishState({ dialog: {
    kind: 'delete', name: playlist.name,
    remove() {
      if (!playlists.remove(playlist.id)) return false;
      focusPlaylistControl('[data-new-playlist]');
      return true;
    },
  } });
}
function playEntry(entry) {
  if (!entry?.track) return;
  state.queue.setCurrent(entry.entryId);
  startPlayback(entry.track);
}
function startPlayback(song, playbackList = null) {
  themeController?.cancel();
  lyrics.reset();
  void api.setCurrentVideoId(song.videoId || '');
  // Lyrics are attached to the active playback object. Collection rows keep their published track references.
  playback.play({ ...song }, { playbackList });
}
function playSong(song, list = null) {
  if (!song) return;
  if (!list?.length) state.queue.setCurrent(song);
  startPlayback(song, list);
}
function playSavedTrack(route, key) {
  const { tracks } = collectionSnapshots[route].getSnapshot();
  playSong(findSong(key), route === 'history' ? tracks.map(withoutHistoryEntry) : tracks);
}
function playSearchTrack(key) {
  playSong(findSong(key), state.searchResults);
}
function playHomeTrack(key, keys) {
  playSong(findSong(key), keys.map(findSong).filter(Boolean));
}
function nextTrack({ automatic = false } = {}) {
  const next = state.queue.next({ automatic });
  if (next) playEntry(next);
  else if (automatic) publishState({ playing: false, playbackStatus: 'ended' });
}
function previousTrack() { const previous = state.queue.previous(); if (previous) playEntry(previous); }
function updateTheme(source = artUrl(state.currentSong, { size: 'compact' })) { if (!themeController) return; themeController.applyArtwork(source || FALLBACK_ART, state.theme).then((result) => { if (!result?.stale) { state.palette = result.palette; } }).catch(() => {}); }
function publishQueueChange() {
  // The model mutates in place. Notify subscribers after a completed queue action.
  publishState({});
}
function moveQueueEntry(fromId, toId) {
  const from = state.queue.items.findIndex((item) => item.entryId === fromId);
  const to = state.queue.items.findIndex((item) => item.entryId === toId);
  if (!state.queue.move(from, to)) return false;
  publishQueueChange();
  return true;
}
const queuePanelActions = {
  add: openQueuePicker,
  clear() { state.queue.clearUpcoming(); publishQueueChange(); },
  play: (id) => playEntry(state.queue.items.find((item) => item.entryId === id)),
  remove(id) { if (state.queue.remove(id)) publishQueueChange(); },
  move: moveQueueEntry,
  moveRelative(id, offset) {
    const pending = state.queue.upcoming();
    const index = pending.findIndex((entry) => entry.entryId === id);
    const target = pending[index + offset];
    return index >= 0 && Boolean(target) && moveQueueEntry(id, target.entryId);
  },
};
function openQueuePicker() {
  const tracks = dedupe([...state.searchResults, ...state.songs, ...state.likedSongs, ...state.history,
    ...state.playlists.flatMap(p => p.songs), ...state.recommendations]).map(withoutHistoryEntry);
  if (!tracks.length) { navigate('search'); return; }
  publishState({ dialog: {
    kind: 'queue', tracks,
    choose(index, next) {
      if (next) state.queue.playNext(tracks[index]);
      else state.queue.add(tracks[index]);
      publishQueueChange();
    },
  } });
}

function setPlaybackVolume(value) {
  playback.volume(value);
  if (state.volume > 0) lastAudibleVolume = state.volume;
}

function toggleMute() {
  if (state.muted && state.volume === 0) {
    settingsActions.setVolume(lastAudibleVolume);
    return;
  }
  const muted = !state.muted;
  player.volume = muted ? 0 : state.volume;
  publishState({ muted });
}
function toggleShuffle() {
  state.queue.setShuffle(!state.queue.shuffle);
  publishState({});
}


const presentation = { icons, trackKey, artUrl, formatTime, fallbackArt: FALLBACK_ART };
const ui = {
  shell: store.selectSnapshot(({ currentView, previousView, panelOpen, panel, liked, query, dialog, storageError }) => ({
    currentView, previousView, panelOpen, panel, likeCount: liked.length, query, dialog, storageError, compact: compactContext.matches,
  })),
  bridge: window.seynWindow, icons, navigate, routeReady, closePanel, setPanel,
  dismissStorageError: () => publishState({ storageError: null }),
  dismiss: () => publishState({ dialog: null }),
  searchInput(query) {
    resetSearch(query);
    if (state.currentView !== 'search') navigate('search');
  },
  submit: search,
  settings: { ...settingsSnapshot, trackKey, artUrl, fallbackArt: FALLBACK_ART, actions: settingsActions },
  playlists: { ...playlistSnapshot, ...presentation, actions: playlistViewActions },
  search: { ...searchSnapshot, ...presentation,
    actions: { ...trackViewActions, play: playSearchTrack, selectCategory: setSearchCategory, retry: search } },
  home: { ...homeSnapshot, ...presentation, greeting: SESSION_GREETING,
    actions: { ...trackViewActions, play: playHomeTrack, navigate } },
  ...Object.fromEntries(Object.entries(collectionSnapshots).map(([route, snapshot]) => [route, {
    ...snapshot, ...presentation, route,
    actions: { ...trackViewActions, play: key => playSavedTrack(route, key), browseFolder: settingsActions.browseFolder,
      sortHistory: sort => publishState({ historySort: sort }), retryLibrary: library.load },
  }])),
  player: { ...playerProps, track: compactTrackSnapshot, expand: () => navigate('now') },
  now: { ...playerProps, track: expandedTrackSnapshot, promoteArtwork,
    collapse: () => navigate('collapse-now'), like: trackViewActions.like, add: trackViewActions.add },
  lyrics: { ...lyricsSnapshot, cursor: lyricCursor, actions: lyricsPanelActions, scrollToLine: scrollLyricLine },
  queue: { ...queueSnapshot, icons, artUrl, fallbackArt: FALLBACK_ART, durationSeconds, formatTime, actions: queuePanelActions },
};

function bindGlobal() {
  navigation.bind();
  player.addEventListener('timeupdate', () => {
    state.position = player.currentTime || 0;
    state.duration = Number.isFinite(player.duration) ? player.duration : state.duration;
    updatePlaybackProgress();
    updateLyricCursor();
  });
  player.addEventListener('loadedmetadata', () => {
    state.duration = player.duration || durationSeconds(state.currentSong);
    updatePlaybackProgress();
  });
  player.addEventListener('ended', () => nextTrack({ automatic: true }));
}

async function bootstrap() {
  try { const module = await import('./src/renderer/theme/productionTheme.js'); themeController = module.createProductionThemeController(document); } catch (error) { console.warn('[theme] dynamic colour engine unavailable', error); }
  let settings;
  try {
    settings = await api.getSettings();
  } catch (error) {
    console.warn('[settings] startup read failed', error);
    state.storageError = 'Could not load saved settings. Seyn is using session defaults.';
  }
  Object.assign(state, settings || {});
  state.theme = ['dark', 'light', 'oled'].includes(state.theme) ? state.theme : 'dark';
  themeController?.applyMode(state.theme);
  if (new URLSearchParams(location.search).get('preview') === 'calendar') state.appearanceStyle = 'warm';
  applyAppearanceStyle(state.appearanceStyle);
  state.volume = Number.isFinite(Number(state.volume)) ? Number(state.volume) : 0.8;
  state.liked = Array.isArray(state.liked) ? state.liked : []; state.likedSongs = Array.isArray(state.likedSongs) ? state.likedSongs : []; state.playlists = Array.isArray(state.playlists) ? state.playlists : []; state.playCounts = state.playCounts || {};
  const savedHistory = Array.isArray(settings?.history) ? settings.history : [];
  // Legacy profiles can contain multiple playback events per track, newest first.
  state.history = historyController.restore(savedHistory);
  state.musicFolder = settings?.musicFolder || ''; state.autoReplay = Boolean(settings?.autoReplay); state.syncLyrics = settings?.syncLyrics !== false; state.queue.setRepeat(state.autoReplay ? 'one' : 'off');
  state.volume = Math.max(0, Math.min(1, state.volume)); player.volume = state.volume;
  state.muted = state.volume === 0;
  if (!state.muted) lastAudibleVolume = state.volume;
  playback = window.SeynPlayback.createPlaybackController({
    audio: player, api, state, queue: state.queue,
    setState(update) {
      const next = typeof update === 'function' ? update(state) : update;
      publishState(next);
      updatePlaybackProgress();
    },
    emitMetric: emitPerformanceMetric, performanceNow, onTrackReady: trackReady,
  });
  bindGlobal();
  window.SeynReactViews.mountApp(document.getElementById('app'), ui);
  void library.load();
  void refreshRecommendations();
  void loadCacheInfo();
}

async function loadCacheInfo() {
  try {
    const cacheFiles = await api.getCacheFiles();
    publishState({ cacheInfo: `${Array.isArray(cacheFiles) ? cacheFiles.length : 0} cached files` });
  } catch {
    publishState({ cacheInfo: 'Cache information unavailable' });
  }
}
bootstrap();
