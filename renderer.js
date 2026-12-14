const FALLBACK_ART = new URL('runtime-assets/no-cover.svg', location.href).href;
const { createStore } = window.SeynStore;
const { createQueueModel } = window.SeynQueueModel;

const SESSION_GREETING = (() => {
  const hour = new Date().getHours();
  const timeAware = hour < 12 ? ['Good morning.'] : hour < 18 ? ['Good afternoon.'] : ['Good evening.'];
  const general = ['Good to see you again.', "What's on your mind today?", 'What are we listening to today?', 'Find something you love.', 'Back for another listen?', 'Something for your mood.'];
  const options = [...timeAware, ...general];
  return options[Math.floor(Math.random() * options.length)];
})();

const icons = {
  home: '<path d="m4 10 8-6 8 6v9a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9Z"/>',
  search: '<circle cx="11" cy="11" r="5.5"/><path d="m16 16 4 4"/>',
  library: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  playlist: '<path d="M4 6h11M4 11h11M4 16h7"/><path d="M18 14v6m0 0a2 2 0 1 1-2-2m2 2V7l3-1"/>',
  heart: '<path d="M12 20.5S3 15.2 3 9.2C3 6.6 4.9 5 7.1 5c2 0 3.5 1.1 4.9 2.7C13.4 6.1 14.9 5 16.9 5 19.1 5 21 6.6 21 9.2c0 6-9 11.3-9 11.3Z"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.3-5.7L4 8.5"/><path d="M4 4v4.5h4.5M12 8v4l2.8 1.7"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.7 1.7-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-2.4v-.2a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L8 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H6v-2.4h.8a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L8 8.6l1.7-1.7.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.6v-.2h2.4v.2a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1 1.7 1.7-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2V14h-.2a1.7 1.7 0 0 0-1.6 1Z"/>',
  shuffle: '<path d="M4 7h2.3c3.6 0 4.4 6 8 6H20M17 4l3 3-3 3M4 17h2.3c1.2 0 2.1-.6 2.8-1.5M17 14l3 3-3 3"/>',
  previous: '<path d="M6 5v14M10 12l9-7v14l-9-7Z"/>',
  next: '<path d="M18 5v14M14 12 5 5v14l9-7Z"/>',
  repeat: '<path d="M4 7h14l-3-3m3 3-3 3M20 17H6l3 3m-3-3 3-3"/>',
  play: '<path d="m8 5 11 7-11 7V5Z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="2.5"/>',
  volume: '<path d="M4 10h3l5-4v12l-5-4H4v-4Zm12 2.5c1.4-1.3 1.4-3.7 0-5M18.5 7c2.2 2 2.2 8 0 10"/>',
  mute: '<path d="M4 10h3l5-4v12l-5-4H4v-4Zm13 0 4 4m0-4-4 4"/>',
  lyrics: '<path d="M5 5h14M5 10h14M5 15h8"/><path d="M17 16v4m0 0a2 2 0 1 1-2-2m2 2v-6l3-1"/>',
  queue: '<path d="M4 6h11M4 11h11M4 16h7"/><path d="M17 16h4M17 20h4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M5 7h14M10 4h4l1 3H9l1-3Zm-3 3 1 13h8l1-13M10 11v6m4-6v6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  more: '<circle cx="5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1" fill="currentColor" stroke="none"/>',
  equalizer: '<path d="M5 14V10m4 7V7m4 10V5m4 9v-4" stroke-width="2.2"/>',
};
const state = {
  currentView: 'home', previousView: 'home', panel: 'lyrics', panelOpen: false,
  currentSong: null, playbackStatus: 'idle', playbackError: '', playing: false,
  position: 0, duration: 0, volume: 0.8, muted: false, theme: 'dark', syncLyrics: true,
  autoReplay: false, songs: [], videos: [], searchResults: [], query: '', searchCategory: 'songs',
  searchStatus: 'idle', recommendations: [], similarSongs: [], liked: [], likedSongs: [],
  history: [], playlists: [], playCounts: {}, selectedPlaylistId: null, lyricsToken: 0, lyricsStatus: 'idle', activeLyricIndex: -1,
  similarToken: 0, recommendationToken: 0, queue: createQueueModel(), palette: null,
};
const store = createStore(state);
const settingsSnapshot = store.selectSnapshot(({ theme, volume, autoReplay, syncLyrics, musicFolder, cacheInfo }) => ({
  theme, volume, autoReplay, syncLyrics, musicFolder, cacheInfo,
}));
const collectionFields = { library: 'songs', history: 'history', likes: 'likedSongs' };
const collectionTrackKeys = new WeakMap();
function createCollectionIndicatorSelector() {
  let visibleLikes = null;
  return (tracks, { liked, currentSong, playing }) => {
    let currentKey = null;
    let matchingLikes = null;
    if (tracks?.length && (liked.length || currentSong)) {
      let keys = collectionTrackKeys.get(tracks);
      if (!keys) {
        keys = new Set(tracks.map(trackKey));
        collectionTrackKeys.set(tracks, keys);
      }
      const key = currentSong && trackKey(currentSong);
      if (keys.has(key)) currentKey = key;
      const matches = liked.filter((id) => keys.has(id));
      if (matches.length) {
        if (!visibleLikes || matches.length !== visibleLikes.length ||
            matches.some((id, index) => id !== visibleLikes[index])) {
          visibleLikes = Object.freeze(matches);
        }
        matchingLikes = visibleLikes;
      }
    }
    visibleLikes = matchingLikes;
    return { liked: matchingLikes, currentKey, playing: Boolean(currentKey && playing) };
  };
}
const playlistIndicators = createCollectionIndicatorSelector();
const playlistSnapshot = store.selectSnapshot((current) => {
  const { playlists, selectedPlaylistId } = current;
  const selected = selectedPlaylistId && playlists.find((playlist) => playlist.id === selectedPlaylistId) || null;
  return { playlists: selected ? null : playlists, selected, ...playlistIndicators(selected?.songs, current) };
});
const collectionSnapshots = Object.fromEntries(Object.entries(collectionFields).map(([route, field]) => {
  const indicators = createCollectionIndicatorSelector();
  return [route, store.selectSnapshot((current) => {
    const tracks = current[field];
    return { tracks, ...indicators(tracks, current) };
  })];
}));
const searchIndicators = createCollectionIndicatorSelector();
const searchSnapshot = store.selectSnapshot((current) => {
  const { searchResults: tracks, searchStatus: status, searchCategory: category } = current;
  return { tracks, status, category, ...searchIndicators(tracks, current) };
});
function createShelfSelector(limit) {
  let cached;
  return (excludedKey, ...groups) => {
    const tracks = [];
    const seen = new Set(excludedKey ? [excludedKey] : []);
    shelf: for (const group of groups) {
      for (const song of group) {
        const key = trackKey(song);
        if (seen.has(key)) continue;
        seen.add(key);
        tracks.push(song);
        if (tracks.length === limit) break shelf;
      }
    }
    const previous = cached?.deref();
    if (previous?.length === tracks.length && tracks.every((track, index) => track === previous[index])) return previous;
    const shelfTracks = Object.freeze(tracks);
    cached = new WeakRef(shelfTracks);
    return shelfTracks;
  };
}
const continueListeningShelf = createShelfSelector(5);
const madeForYouShelf = createShelfSelector(10);
const homeIndicators = createCollectionIndicatorSelector();
const homeSnapshot = store.selectSnapshot((current) => {
  const { history, recommendations, similarSongs, songs, currentSong } = current;
  const continueListening = continueListeningShelf(null, history);
  const tracks = madeForYouShelf(currentSong && trackKey(currentSong), recommendations, similarSongs, songs);
  return {
    continueListening, tracks,
    hasLocalSongs: songs.length > 0,
    hasRecommendations: recommendations.length > 0,
    ...homeIndicators(tracks, current),
  };
});
let cachedUpcoming;
const queueSnapshot = store.selectSnapshot(({ queue, playbackStatus, playing }) => {
  const current = queue.current();
  const upcoming = queue.upcoming();
  const previous = cachedUpcoming?.deref();
  const sameOrder = previous?.length === upcoming.length && upcoming.every((entry, index) => entry === previous[index]);
  const entries = sameOrder ? previous : Object.freeze(upcoming);
  if (!sameOrder) cachedUpcoming = new WeakRef(entries);
  const label = playbackStatus === 'error' ? 'Unavailable' : playing ? 'Playing now' : 'Current track';
  return { current, upcoming: entries, label };
});
const emptyLyricLines = Object.freeze([]);
const lyricsSnapshot = store.selectSnapshot(({ currentSong, lyricsStatus, syncLyrics }) => ({
  track: currentSong ? trackKey(currentSong) : null,
  status: lyricsStatus,
  text: currentSong?.lyrics || '',
  lines: currentSong?.lyricsLines || emptyLyricLines,
  sync: syncLyrics,
}));
const lyricCursorListeners = new Set();
const lyricCursor = {
  getSnapshot: () => state.activeLyricIndex,
  subscribe(listener) {
    lyricCursorListeners.add(listener);
    return () => lyricCursorListeners.delete(listener);
  },
};
const playerControlsSnapshot = store.selectSnapshot(({ playing, queue, volume, muted, panelOpen, panel }) => ({
  playing, shuffle: queue.shuffle, repeat: queue.repeat, volume, muted, openPanel: panelOpen ? panel : null,
}));
const compactTrackSnapshot = store.selectSnapshot(({ currentSong, playbackStatus, playbackError }) => ({
  title: currentSong?.title || 'Nothing playing',
  artworkAlt: currentSong?.title || '',
  artwork: artUrl(currentSong),
  subtitle: playbackError || (playbackStatus === 'preparing' ? 'Preparing playback…' : currentSong?.artist || 'Select a song'),
}));
const expandedTrackSnapshot = store.selectSnapshot(({ currentSong, previousView, liked, playbackStatus, playbackError }) => {
  const key = currentSong ? trackKey(currentSong) : null;
  const artwork = artworkSources(currentSong);
  return {
    key, previousView, liked: key !== null && liked.includes(key), playbackStatus, playbackError,
    title: currentSong?.title || 'Untitled', artist: currentSong?.artist || 'Unknown artist',
    artworkAlt: currentSong?.title || 'track', album: currentSong?.album || '',
    artwork: artwork.low, highArtwork: artwork.high !== artwork.low ? artwork.high : '',
  };
});

const player = document.getElementById('player');
const api = window.electronAPI;
const settingsActions = window.SeynSettings.createSettingsActions({
  state, api, publish: publishState,
  applyTheme: (mode) => themeController?.applyMode(mode),
  setVolume: (value) => playback.volume(value),
});
const playlists = window.SeynPlaylists.createPlaylistActions({
  getState: store.getState, publish: publishState, persist: saveSettings, trackKey,
});
const playlistViewActions = {
  open: openPlaylist, back: backFromPlaylist, create: () => createPlaylist(), delete: deletePlaylist,
  editTrack: editPlaylistTracks, play: playPlaylistTrack,
  move: (id, index, offset, track) => playlists.editTracks(id, index, offset, track),
  like: (index) => toggleLike(selectedPlaylist()?.songs?.[index]),
  add: (index) => addToPlaylist(selectedPlaylist()?.songs?.[index]),
};
const compactContext = matchMedia('(max-width: 1100px)');
const metadata = window.SeynMetadata.createMetadataController({ api, onMetric: emitPerformanceMetric });
let themeController = null;
let playback;
let performanceSequence = 0;

function emitPerformanceMetric(metric) { const event = { timestamp: new Date().toISOString(), ...metric }; console.info('[seyn-performance]', JSON.stringify(event)); api.emitPerformanceMetric?.(metric); }
function performanceNow() { return window.performance?.now?.() ?? Date.now(); }
function requestId(kind) { performanceSequence += 1; return `${kind}-${Date.now()}-${performanceSequence}`; }
function trackKey(song) { return String(song?.id || song?.videoId || song?.path || `${song?.title || ''}::${song?.artist || ''}`); }
function artworkValue(song, { expanded = false, card = false } = {}) {
  const variants = Array.isArray(song?.thumbnailVariants) ? song.thumbnailVariants.map((item) => typeof item === 'string' ? item : item?.url).filter(Boolean) : [];
  const candidates = expanded
    ? [song?.thumbnailLarge, song?.artwork, song?.highResThumbnail, variants.at(-1), song?.thumbnail, song?.art]
    : [song?.thumbnailMedium, card ? variants.at(-2) : null, song?.thumbnail, song?.art];
  return candidates.find((value) => typeof value === 'string' && value.trim()) || '';
}
function artUrl(song, options = {}) { const value = artworkValue(song, options); if (!value) return FALLBACK_ART; return /^(https?:|file:|data:)/i.test(value) ? value : `file://${encodeURI(value)}`; }
function artworkSources(song) { return { low: artUrl(song, { card: true }), high: artUrl(song, { expanded: true }) }; }
function formatTime(value) { const seconds = Math.max(0, Math.floor(Number(value) || 0)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; }
function durationSeconds(song) { if (Number.isFinite(Number(song?.seconds))) return Number(song.seconds); const value = String(song?.duration || '0:00').split(':').map(Number); return value.length === 2 ? value[0] * 60 + value[1] : Number(value[0]) || 0; }
function publishState(patch) { store.setState(current => Object.assign(current, patch)); }
function saveSettings(patch) { void api.setSettings(patch); }
function dedupe(items) { const seen = new Set(); return (items || []).filter((item) => { const key = trackKey(item); if (seen.has(key)) return false; seen.add(key); return true; }); }
function setRange(input, value, max) { if (!input) return; const ratio = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0; input.style.setProperty('--progress', `${ratio}%`); }

function promoteArtwork(image, highResolution) {
  if (!highResolution || highResolution === image.currentSrc || highResolution === image.src) return;
  const preload = new Image();
  let animation;
  preload.onload = () => {
    if (!image.isConnected) return;
    image.classList.add('changing');
    image.src = highResolution;
    animation = requestAnimationFrame(() => image.classList.remove('changing'));
  };
  preload.src = highResolution;
  return () => {
    preload.onload = null;
    if (animation !== undefined) cancelAnimationFrame(animation);
    image.classList.remove('changing');
  };
}
const progressListeners = new Set();
function connectProgress(range, elapsed, duration) {
  function update(position, max) {
    const upperBound = String(Math.max(1, max));
    if (range.max !== upperBound) range.max = upperBound;
    range.value = position;
    setRange(range, position, max);
    const elapsedText = formatTime(position);
    const durationText = formatTime(max);
    if (elapsed.textContent !== elapsedText) elapsed.textContent = elapsedText;
    if (duration.textContent !== durationText) duration.textContent = durationText;
  }
  update(state.position, state.duration || durationSeconds(state.currentSong));
  progressListeners.add(update);
  return () => progressListeners.delete(update);
}
function updatePlaybackProgress() {
  const duration = state.duration || durationSeconds(state.currentSong);
  progressListeners.forEach((update) => update(state.position, duration));
}

const playerActions = {
  toggle: () => playback.toggle(), previous: previousTrack, next: () => nextTrack(), shuffle: toggleShuffle,
  repeat: settingsActions.cycleRepeat, mute: toggleMute, panel: togglePanel,
  seek(seconds) {
    playback.seek(seconds);
    state.position = player.currentTime || 0;
    updatePlaybackProgress();
    updateLyricCursor();
  },
  volume(value, expanded) {
    if (expanded) playback.volume(value);
    else settingsActions.setVolume(value);
  },
};
const playerProps = { controls: playerControlsSnapshot, connectProgress, icons, fallbackArt: FALLBACK_ART, actions: playerActions };

function findSong(key) { return [state.currentSong, ...state.songs, ...state.videos, ...state.searchResults, ...state.likedSongs, ...state.history, ...state.recommendations, ...state.similarSongs, ...state.playlists.flatMap((p) => p.songs || [])].filter(Boolean).find((song) => trackKey(song) === key); }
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
  const action = offset === 0 ? 'remove' : offset < 0 ? 'up' : 'down';
  focusPlaylistControl(
    `[data-playlist-${action}="${target}"]:enabled`,
    `[data-playlist-up="${target}"]:enabled, [data-playlist-down="${target}"]:enabled`,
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
function upgradeSavedArtwork(song) {
  if (!song) return;
  const key = trackKey(song);
  function update(items) {
    let changed = false;
    const updated = items.map((item) => {
      if (trackKey(item) !== key) return item;
      const merged = { ...item, ...song, id: item.id || key };
      if (JSON.stringify(merged) === JSON.stringify(item)) return item;
      changed = true;
      return merged;
    });
    return changed ? updated : items;
  }
  const history = update(state.history);
  const likedSongs = update(state.likedSongs);
  playlists.updateArtwork(song);
  if (history === state.history && likedSongs === state.likedSongs) return;
  publishState({ history, likedSongs });
  saveSettings({ history, likedSongs });
}
let recordedRequest;
function trackReady(song, id) {
  if (recordedRequest !== id) {
    recordedRequest = id;
    const key = trackKey(song);
    upgradeSavedArtwork(song);
    state.playCounts[key] = (state.playCounts[key] || 0) + 1;
    const previous = state.history.find(item => trackKey(item) === key);
    const history = [{ ...previous, ...song, id: key }, ...state.history.filter(item => trackKey(item) !== key)];
    publishState({ history });
    saveSettings({ history, playCounts: state.playCounts });
  }
  updateTheme(artworkSources(song).high);
  void fetchLyrics(song);
}

async function fetchLyrics(song) {
  if (!song?.videoId || song.source !== 'youtube-music') return;
  const token = ++state.lyricsToken;
  publishState({ lyricsStatus: 'loading' });
  try {
    const result = await metadata.lyrics(song.videoId, song.source);
    if (token !== state.lyricsToken || state.currentSong !== song) return;
    const value = typeof result.value === 'string' ? { lyrics: result.value, lines: [] } : (result.value || {});
    song.lyrics = String(value.lyrics || '');
    song.lyricsLines = Array.isArray(value.lines) ? value.lines : [];
    updateLyricCursor();
    publishState({ lyricsStatus: 'ready' });
  } catch {
    if (token !== state.lyricsToken || state.currentSong !== song) return;
    song.lyrics = '';
    song.lyricsLines = emptyLyricLines;
    setLyricCursor(-1);
    publishState({ lyricsStatus: 'error' });
  }
}
const lyricsPanelActions = {
  retry: () => fetchLyrics(state.currentSong),
  seek: (seconds) => playback.seek(seconds),
};
function scrollLyricLine(line) {
  line?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' });
}
function setLyricCursor(index) {
  const previous = state.activeLyricIndex;
  if (previous === index) return;
  state.activeLyricIndex = index;
  lyricCursorListeners.forEach((listener) => listener());
}
function updateLyricCursor() {
  const lines = state.currentSong?.lyricsLines || emptyLyricLines;
  setLyricCursor(lines.findLastIndex((line) => Number(line.start) <= state.position));
}
async function refreshRecommendations() {
  if (state.recommendations.length || state.recommendationToken) return;
  const token = ++state.recommendationToken;
  const queries = state.history.length ? [`${state.history[0].artist || state.history[0].title} similar songs`] : ['indie music discoveries', 'popular songs'];
  try { const batches = await Promise.all(queries.map((query) => metadata.search(query, 'youtube-music', 'recommendations'))); if (token !== state.recommendationToken) return; publishState({ recommendations: dedupe(batches.flatMap((result) => result.value || [])).slice(0, 18) }); } catch { if (token === state.recommendationToken) { publishState({ recommendations: [] }); } }
}
async function search() {
  const query = state.query.trim(); if (!query) return;
  const source = state.searchCategory === 'videos' ? 'youtube' : 'youtube-music';
  const token = requestId('search');
  metadata.cancelKind('search');
  publishState({ activeSearchToken: token, searchStatus: 'loading', searchResults: [] });
  try {
    const result = await metadata.search(query, source, 'search');
    if (state.activeSearchToken !== token) return;
    publishState({ searchResults: result.value || [], searchStatus: 'ready' });
  } catch {
    if (state.activeSearchToken !== token) return;
    publishState({ searchStatus: 'error' });
  }
}
function setSearchCategory(category) {
  publishState({ searchCategory: category });
  if (state.query.trim()) search();
}
function resetSearch(query) {
  publishState({ activeSearchToken: null, searchResults: [], searchStatus: 'idle', query });
}
function playEntry(entry) {
  if (!entry?.track) return;
  state.queue.setCurrent(entry.entryId);
  startPlayback(entry.track);
}
function startPlayback(song, playbackList = null) {
  metadata.cancelKind('lyrics');
  state.lyricsToken++;
  state.lyricsStatus = 'idle';
  setLyricCursor(-1);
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
  playSong(findSong(key), state[collectionFields[route]]);
}
function playSearchTrack(key) {
  playSong(findSong(key), state.searchResults);
}
function playHomeTrack(key, keys) {
  playSong(findSong(key), keys.map(findSong).filter(Boolean));
}
function nextTrack(options) {
  const next = state.queue.next(options);
  if (next) playEntry(next);
  else {
    player.pause();
    publishState({ playing: false, playbackStatus: 'ended' });
  }
}
function previousTrack() { const previous = state.queue.previous(); if (previous) playEntry(previous); }
function updateTheme(source = artworkSources(state.currentSong || {}).high) { if (!themeController) return; themeController.cancel(); themeController.applyArtwork(source || FALLBACK_ART, state.theme).then((result) => { if (!result?.stale) { state.palette = result.palette; } }).catch(() => {}); }
let previousScrollTop = 0;
let restoreScroll = false;
function navigate(route) {
  let { previousView, panelOpen } = state;
  restoreScroll = route === 'collapse-now';
  if (route === 'now' && state.currentView !== 'now') {
    previousScrollTop = document.getElementById('viewRoot').scrollTop;
    previousView = state.currentView;
    panelOpen = Boolean(state.currentSong) && !compactContext.matches;
  } else if (compactContext.matches) {
    panelOpen = false;
  }
  const currentView = restoreScroll ? previousView : route;
  publishState({ previousView, panelOpen, currentView });
  if (route === 'search') focusSearch();
}
function focusSearch() { document.getElementById('globalSearch')?.focus(); }
function routeReady() {
  if (state.currentView === 'search') focusSearch();
  document.getElementById('viewRoot').scrollTop = restoreScroll ? previousScrollTop : 0;
  restoreScroll = false;
}
function setPanel(panel) { publishState({ panel, panelOpen: true }); }
let contextTrigger;
function closePanel() {
  publishState({ panelOpen: false });
  requestAnimationFrame(() => {
    const fallback = state.currentView === 'now'
      ? document.querySelector('.now-panel-actions [data-context="' + state.panel + '"]')
      : document.getElementById(state.panel === 'lyrics' ? 'playerLyrics' : 'playerQueue');
    (contextTrigger?.isConnected && contextTrigger.offsetWidth ? contextTrigger : fallback)?.focus();
  });
}
function togglePanel(panel, trigger) {
  contextTrigger = trigger;
  if (state.panelOpen && state.panel === panel) closePanel();
  else {
    setPanel(panel);
    requestAnimationFrame(() => document.querySelector('.panel-tab.active')?.focus());
  }
}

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
    ...state.playlists.flatMap(p => p.songs), ...state.recommendations]);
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

function toggleMute() {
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
  shell: store.selectSnapshot(({ currentView, previousView, panelOpen, panel, liked, query, dialog }) => ({
    currentView, previousView, panelOpen, panel, likeCount: liked.length, query, dialog, compact: compactContext.matches,
  })),
  bridge: window.seynWindow, icons, navigate, routeReady, closePanel, setPanel,
  dismiss: () => publishState({ dialog: null }),
  searchInput(query) {
    if (!query) metadata.cancelKind('search');
    resetSearch(query);
    if (state.currentView !== 'search') navigate('search');
  },
  submit: search,
  settings: { ...settingsSnapshot, actions: settingsActions },
  playlists: { ...playlistSnapshot, ...presentation, actions: playlistViewActions },
  search: { ...searchSnapshot, ...presentation,
    actions: { ...trackViewActions, play: playSearchTrack, selectCategory: setSearchCategory, retry: search } },
  home: { ...homeSnapshot, ...presentation, greeting: SESSION_GREETING,
    actions: { ...trackViewActions, play: playHomeTrack, navigate } },
  ...Object.fromEntries(Object.entries(collectionSnapshots).map(([route, snapshot]) => [route, {
    ...snapshot, ...presentation, route,
    actions: { ...trackViewActions, play: key => playSavedTrack(route, key), browseFolder: settingsActions.browseFolder },
  }])),
  player: { ...playerProps, track: compactTrackSnapshot, expand: () => navigate('now') },
  now: { ...playerProps, track: expandedTrackSnapshot, promoteArtwork,
    collapse: () => navigate('collapse-now'), like: trackViewActions.like, add: trackViewActions.add },
  lyrics: { ...lyricsSnapshot, cursor: lyricCursor, actions: lyricsPanelActions, scrollToLine: scrollLyricLine },
  queue: { ...queueSnapshot, icons, artUrl, fallbackArt: FALLBACK_ART, durationSeconds, formatTime, actions: queuePanelActions },
};

function bindGlobal() {
  compactContext.addEventListener('change', () => {
    if (compactContext.matches && state.panelOpen) {
      if (document.getElementById('contextPanel')?.contains(document.activeElement)) closePanel();
      else publishState({ panelOpen: false });
    } else publishState({});
  });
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
  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (state.currentView === 'now') navigate('search');
      else focusSearch();
      return;
    }
    if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
    const active = document.activeElement;
    const typing = active && (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(active.tagName) || active.isContentEditable);
    if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const offset = event.key === 'ArrowRight' ? 5 : -5;
      playerActions.seek((Number(player.currentTime) || 0) + offset);
    } else if (event.key === ' ') {
      event.preventDefault();
      playerActions.toggle();
    }
  });
}

async function bootstrap() {
  try { const module = await import('./src/renderer/theme/productionTheme.js'); themeController = module.createProductionThemeController(document); } catch (error) { console.warn('[theme] dynamic colour engine unavailable', error); }
  const settings = await api.getSettings();
  Object.assign(state, settings || {});
  state.theme = ['dark', 'light', 'oled'].includes(state.theme) ? state.theme : 'dark';
  themeController?.applyMode(state.theme);
  state.volume = Number.isFinite(Number(state.volume)) ? Number(state.volume) : 0.8;
  state.liked = Array.isArray(state.liked) ? state.liked : []; state.likedSongs = Array.isArray(state.likedSongs) ? state.likedSongs : []; state.history = Array.isArray(state.history) ? state.history : []; state.playlists = Array.isArray(state.playlists) ? state.playlists : []; state.playCounts = state.playCounts || {};
  state.musicFolder = settings?.musicFolder || ''; state.autoReplay = Boolean(settings?.autoReplay); state.syncLyrics = settings?.syncLyrics !== false; state.queue.setRepeat(state.autoReplay ? 'one' : 'off');
  state.songs = await api.getLocalSongs(); state.volume = Math.max(0, Math.min(1, state.volume)); player.volume = state.volume;
  try { const cacheFiles = await api.getCacheFiles(); state.cacheInfo = `${Array.isArray(cacheFiles) ? cacheFiles.length : 0} cached files`; } catch { state.cacheInfo = 'Cache information unavailable'; }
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
  refreshRecommendations();
}
bootstrap();
