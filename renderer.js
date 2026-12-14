const FALLBACK_ART = new URL('runtime-assets/no-cover.svg', location.href).href;
document.addEventListener('error', ({ target }) => {
  if (target instanceof HTMLImageElement && target.isConnected &&
      !target.closest('#reactView, #reactPanel, #reactPlayer') && target.src !== FALLBACK_ART) target.src = FALLBACK_ART;
}, true);
const { createStore } = window.SeynStore;
const { createQueueModel, entryId } = window.SeynQueueModel;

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
  repeatOne: '<path d="M4 5h14l-3-3m3 3-3 3M20 19H6l3 3m-3-3 3-3M10 10l2-1v6"/>',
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
const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.more}</svg>`;
document.querySelectorAll('[data-icon]').forEach((node) => { node.innerHTML = icon(node.dataset.icon); });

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
const els = {
  viewRoot: document.getElementById('viewRoot'),
  root: document.getElementById('legacyView'), reactView: document.getElementById('reactView'),
  panel: document.getElementById('contextPanel'), legacyPanel: document.getElementById('legacyPanel'), reactPanel: document.getElementById('reactPanel'),
  search: document.getElementById('globalSearch'), clearSearch: document.getElementById('clearSearch'), player: document.getElementById('player'),
  legacyPlayer: document.getElementById('legacyPlayer'), reactPlayer: document.getElementById('reactPlayer'),
  likeCount: document.getElementById('likeCount'),
};
const api = window.electronAPI;
const settingsActions = window.SeynSettings.createSettingsActions({
  state, api, publish(patch) {
    publishState(patch);
    if (Object.hasOwn(patch, 'syncLyrics') && state.panelOpen && !unmountReactPanel) renderPanel();
  }, render,
  applyTheme: (mode) => themeController?.applyMode(mode),
  setVolume: (value) => playback.volume(value),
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
let performanceSequence = 0;

function emitPerformanceMetric(metric) { const event = { timestamp: new Date().toISOString(), ...metric }; console.info('[seyn-performance]', JSON.stringify(event)); api.emitPerformanceMetric?.(metric); }
function performanceNow() { return window.performance?.now?.() ?? Date.now(); }
function requestId(kind) { performanceSequence += 1; return `${kind}-${Date.now()}-${performanceSequence}`; }
function escapeHtml(value = '') { return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;'); }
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
function commit(mutator, shouldRender = true) { store.setState((current) => { mutator(current); return current; }); if (shouldRender) render(); }
function publishState(patch) { commit((current) => Object.assign(current, patch), false); }
function saveSettings(patch) { void api.setSettings(patch); }
function dedupe(items) { const seen = new Set(); return (items || []).filter((item) => { const key = trackKey(item); if (seen.has(key)) return false; seen.add(key); return true; }); }
function setRange(input, value, max) { if (!input) return; const ratio = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0; input.style.setProperty('--progress', `${ratio}%`); }

function songRow(song, index = '', options = {}) {
  const key = trackKey(song); const liked = state.liked.includes(key); const current = state.currentSong && trackKey(state.currentSong) === key;
  return `<div class="track-row ${current ? 'current' : ''}" data-song-key="${escapeHtml(key)}"${options.playlistSize ? ` data-track-index="${index - 1}" draggable="${options.playlistSize > 1}"` : ''}>
    <span class="index">${current && state.playing ? icon('equalizer') : escapeHtml(index)}</span><img ${options.playlistSize ? 'draggable="false" ' : ''}src="${escapeHtml(artUrl(song, { compact: true }))}" alt="Artwork for ${escapeHtml(song.title || 'track')}">
    <button class="track-copy" data-play="${escapeHtml(key)}" aria-label="Play ${escapeHtml(song.title)}"><strong>${escapeHtml(song.title || 'Untitled')}</strong><small>${escapeHtml(song.artist || song.author || 'Unknown artist')}</small></button>
    <span class="duration">${escapeHtml(typeof song.duration === 'string' ? song.duration : (song.duration ? formatTime(song.duration) : '—'))}</span>
    <button class="row-action ${liked ? 'liked' : ''}" data-like="${escapeHtml(key)}" aria-label="${liked ? 'Unlike' : 'Like'} ${escapeHtml(song.title || 'track')}">${icon('heart')}</button>
    <button class="row-action" data-add-playlist="${escapeHtml(key)}" aria-label="Add ${escapeHtml(song.title || 'track')} to playlist">${icon('plus')}</button>
    ${options.playlistSize ? playlistRowActions(index - 1, options.playlistSize, song.title) : ''}
  </div>`;
}
function rowList(items, empty = 'Nothing here yet') { return items?.length ? `<div class="list">${items.map((song, index) => songRow(song, index + 1)).join('')}</div>` : `<div class="empty"><div><strong>${escapeHtml(empty)}</strong><span>Your saved music will appear here.</span></div></div>`; }
function artCard(song) { return `<button class="art-card" data-play="${escapeHtml(trackKey(song))}"><img src="${escapeHtml(artUrl(song, { card: true }))}" alt="Artwork for ${escapeHtml(song.title || 'track')}"><span class="art-card-play" aria-hidden="true">${icon('play')}</span><strong>${escapeHtml(song.title || 'Untitled')}</strong><small>${escapeHtml(song.artist || 'Unknown artist')}</small></button>`; }
function viewHeading(_context, title, subtitle = '') { return `<div class="view-heading"><div><h1 class="view-title">${title}</h1>${subtitle ? `<p class="view-subtitle">${subtitle}</p>` : ''}</div></div>`; }

function homeView() {
  const { continueListening, tracks, hasLocalSongs, hasRecommendations } = homeSnapshot.getSnapshot();
  return `<section class="view home-view"><h1 class="home-greeting">${SESSION_GREETING}</h1>
    ${continueListening.length ? `<section class="content-section"><div class="section-heading"><h2>Continue listening</h2><button data-route="history">See history</button></div><div class="art-strip">${continueListening.map(artCard).join('')}</div></section>` :
      `<div class="start-actions"><button data-route="search">${icon('search')} Search music</button><button data-route="library">${icon('library')} ${hasLocalSongs ? 'Open library' : 'Add local music'}</button></div>`}
    ${tracks.length ? `<section class="content-section"><div class="section-heading"><h2>${hasRecommendations ? 'Made for you' : 'From your library'}</h2><button data-route="search">Explore</button></div>${rowList(tracks)}</section>` : ''}
    </section>`;
}
function nowView() {
  const song = state.currentSong;
  if (!song) return `<section class="view">${viewHeading('Now playing', 'Nothing playing', 'Choose a song from your library or search.')}</section>`;
  const status = state.playbackStatus === 'preparing' ? '<div class="playback-status buffering-indicator">Preparing playback…</div>' : state.playbackError ? `<div class="playback-status playback-error">${escapeHtml(state.playbackError)}</div>` : '';
  const artwork = artworkSources(song);
  return `<section class="view"><div class="now-playing"><button class="collapse-now" data-collapse-now aria-label="Collapse Now Playing">${icon('down')}<span>Back to ${escapeHtml(state.previousView)}</span></button><div class="now-center"><div class="hero-art-wrap"><img class="hero-art" src="${escapeHtml(artwork.low)}" data-highres="${escapeHtml(artwork.high !== artwork.low ? artwork.high : '')}" alt="Album artwork for ${escapeHtml(song.title || 'track')}" loading="eager" decoding="async"></div><div class="now-copy"><div class="now-title-row"><h1 class="now-title">${escapeHtml(song.title || 'Untitled')}</h1><div class="identity-actions"><button class="icon-action ${state.liked.includes(trackKey(song)) ? 'active' : ''}" data-like="${escapeHtml(trackKey(song))}" aria-label="Like track">${icon('heart')}</button><button class="icon-action" data-add-playlist="${escapeHtml(trackKey(song))}" aria-label="More track actions">${icon('more')}</button></div></div><p class="now-artist">${escapeHtml(song.artist || 'Unknown artist')} ${song.album ? `<span class="muted">· ${escapeHtml(song.album)}</span>` : ''}</p><div class="now-progress"><input id="heroSeek" type="range" min="0" max="${Math.max(1, state.duration || durationSeconds(song))}" value="${state.position}" aria-label="Seek current song"><div class="progress-labels"><span>${formatTime(state.position)}</span><span>${formatTime(state.duration || durationSeconds(song))}</span></div></div><div class="hero-transport"><button class="transport-button ${state.queue.shuffle ? 'active' : ''}" data-action="shuffle" aria-label="Shuffle">${icon('shuffle')}</button><button class="transport-button" data-action="previous" aria-label="Previous">${icon('previous')}</button><button class="play-button" data-action="toggle" aria-label="${state.playing ? 'Pause' : 'Play'}">${icon(state.playing ? 'pause' : 'play')}</button><button class="transport-button" data-action="next" aria-label="Next">${icon('next')}</button><button class="transport-button ${state.queue.repeat !== 'off' ? 'active' : ''}" data-action="repeat" aria-label="Repeat">${icon('repeat')}</button></div><div class="expanded-volume"><button class="icon-button" data-action="mute" aria-label="${state.muted ? 'Unmute' : 'Mute'}">${icon(state.muted ? 'mute' : 'volume')}</button><input id="expandedVolume" type="range" min="0" max="1" step="0.01" value="${state.muted ? 0 : state.volume}" aria-label="Expanded volume"></div><div class="now-panel-actions"><button data-context="lyrics" aria-controls="contextPanel">${icon('lyrics')} Lyrics</button><button data-context="queue" aria-controls="contextPanel">${icon('queue')} Queue</button></div>${status}</div></div></div></section>`;
}
function searchView() {
  return `<section class="view search-view">${viewHeading('', 'Search', state.searchStatus === 'loading' ? 'Searching…' : state.searchStatus === 'error' ? 'Search unavailable' : `${state.searchResults.length} results`)}<div class="category-tabs"><button class="category-tab ${state.searchCategory === 'songs' ? 'active' : ''}" data-category="songs">Songs</button><button class="category-tab ${state.searchCategory === 'videos' ? 'active' : ''}" data-category="videos">Videos</button></div>${state.searchStatus === 'loading' ? '<div class="loading">Searching…</div>' : state.searchStatus === 'error' ? '<div class="error-state"><div><strong>Search could not be completed</strong><br><button class="retry-button" data-retry-search>Try again</button></div></div>' : state.searchResults.length ? rowList(state.searchResults) : `<div class="empty"><div><strong>${state.searchStatus === 'ready' ? 'No results found' : 'Search for a song, artist or video'}</strong><span>${state.searchStatus === 'ready' ? 'Try a different spelling or category.' : 'Press Enter to search.'}</span></div></div>`}</section>`;
}
function libraryView() { const content = state.songs.length ? rowList(state.songs, 'No local music found') : '<div class="empty"><div><strong>Your library is empty</strong><span>Choose a folder to add local music.</span><button class="round-action" data-browse-folder>Choose music folder</button></div></div>'; return `<section class="view">${viewHeading('', 'Library', state.songs.length ? `${state.songs.length} local songs` : 'Choose a music folder')} ${content}</section>`; }
function likesView() { return `<section class="view">${viewHeading('', 'Liked songs', `${state.likedSongs.length} ${state.likedSongs.length === 1 ? 'track' : 'tracks'}`)} ${rowList(state.likedSongs, 'Nothing liked yet')} </section>`; }
function historyView() { return `<section class="view">${viewHeading('', 'History', 'Most recent first.')} ${rowList(state.history, 'Your history is empty')} </section>`; }
function playlistsView() {
  const selected = state.playlists.find((item) => item.id === state.selectedPlaylistId);
  if (selected) return `<section class="view playlist-detail">
    <div class="playlist-tools"><button class="round-action" data-playlist-back>${icon('down')} All playlists</button>
      <button class="round-action" data-delete-playlist>${icon('trash')} Delete playlist</button></div>
    ${viewHeading('Playlist', escapeHtml(selected.name), selected.songs.length === 1 ? '1 song' : `${selected.songs.length} songs`)}
    ${selected.songs.length ? `<div class="list">${selected.songs.map((song, i) => songRow(song, i + 1, { playlistSize: selected.songs.length })).join('')}</div>` : rowList([], 'This playlist is empty')}
  </section>`;
  return `<section class="view"><div class="view-heading"><h1 class="view-title">Playlists</h1><button class="round-action" data-new-playlist>${icon('plus')} New playlist</button></div><div class="playlist-list">${state.playlists.length ? state.playlists.map((p) => { const cover = p.songs?.[0]; return `<div class="playlist-card"><button data-open-playlist="${escapeHtml(p.id)}"><span class="playlist-art"><img src="${escapeHtml(artUrl(cover, { card: true }))}" alt=""></span><span class="playlist-card-copy"><h3>${escapeHtml(p.name)}</h3><p>${p.songs.length} ${p.songs.length === 1 ? 'song' : 'songs'}</p></span></button></div>`; }).join('') : '<div class="empty"><div><strong>No playlists yet</strong><span>Create one from any track.</span></div></div>'}</div></section>`;
}
function settingsView() {
  return `<section class="view">${viewHeading('Workspace', 'Settings')}<div class="settings-list"><p class="settings-group-title">Appearance</p><label class="setting-row"><span><strong>Theme</strong><small>Dynamic accents derived from the current artwork.</small></span><select class="setting-select" id="themeSelect"><option value="dark" ${state.theme === 'dark' ? 'selected' : ''}>Dynamic dark</option><option value="oled" ${state.theme === 'oled' ? 'selected' : ''}>OLED black</option><option value="light" ${state.theme === 'light' ? 'selected' : ''}>Dynamic light</option></select></label><p class="settings-group-title">Playback</p><label class="setting-row"><span><strong>Volume</strong><small>Stored for the next session.</small></span><input id="settingsVolume" type="range" min="0" max="1" step="0.01" value="${state.volume}"></label><label class="setting-row"><span><strong>Repeat current song</strong><small>Keep the current track playing when it ends.</small></span><input id="autoReplaySetting" type="checkbox" ${state.autoReplay ? 'checked' : ''}></label><p class="settings-group-title">Lyrics</p><label class="setting-row"><span><strong>Lyrics synchronization</strong><small>Highlight and follow synchronized lines when available.</small></span><input id="syncLyricsSetting" type="checkbox" ${state.syncLyrics ? 'checked' : ''}></label><p class="settings-group-title">Local music</p><div class="setting-row"><span><strong>Music folder</strong><small>${escapeHtml(state.musicFolder || 'No folder selected')}</small></span><button class="round-action" data-browse-folder>Choose folder</button></div><p class="settings-group-title">Storage and cache</p><div class="setting-row"><span><strong>Cache</strong><small>${escapeHtml(state.cacheInfo || 'Cache information unavailable')}</small></span><button class="round-action" data-clear-cache>Clear cache</button></div><div class="setting-row"><span><strong>History</strong><small>Remove your listening history.</small></span><button class="round-action" data-clear-history>Clear history</button></div><p class="settings-group-title">Application information</p><div class="setting-row settings-about"><span><strong>Seyn</strong><small>Desktop music player · version 1.1.0</small></span></div></div></section>`;
}
const reactRouteModes = { settings: 'react', playlists: 'react', library: 'react', history: 'react', likes: 'react', search: 'react', home: 'react', now: 'react' };
let mountedReactRoute;
let unmountReactView;
let disconnectLegacyNow;
function setReactRouteMode(route, mode) {
  if (!Object.hasOwn(reactRouteModes, route)) return;
  reactRouteModes[route] = mode === 'legacy' ? 'legacy' : 'react';
  if (state.currentView === route) renderView();
}
function setSettingsView(mode) { setReactRouteMode('settings', mode); }
function setPlaylistsView(mode) { setReactRouteMode('playlists', mode); }

function renderView() {
  disconnectLegacyNow?.();
  disconnectLegacyNow = null;
  const route = state.currentView;
  document.querySelectorAll('.nav-item[data-route]').forEach((button) => button.classList.toggle('active', button.dataset.route === (state.currentView === 'now' ? state.previousView : state.currentView)));
  document.body.classList.toggle('expanded-player', state.currentView === 'now');
  const bundle = window.SeynReactViews;
  const mount = reactRouteModes[route] === 'react' && (
    route === 'settings' ? bundle?.mountSettings :
      route === 'playlists' ? bundle?.mountPlaylists :
      route === 'search' ? bundle?.mountSearch :
      route === 'home' ? bundle?.mountHome :
      route === 'now' ? bundle?.mountNowPlaying : bundle?.mountTrackCollection
  );
  if (unmountReactView && (!mount || mountedReactRoute !== route)) {
    unmountReactView();
    unmountReactView = null;
    mountedReactRoute = null;
  }
  if (mount) {
    if (!unmountReactView) {
      els.root.replaceChildren();
      els.root.hidden = true;
      els.reactView.hidden = false;
      const presentation = { icons, trackKey, artUrl, formatTime, fallbackArt: FALLBACK_ART };
      let props;
      if (route === 'settings') props = { ...settingsSnapshot, actions: settingsActions };
      else if (route === 'playlists') props = { ...playlistSnapshot, ...presentation, actions: playlistViewActions };
      else if (route === 'search') props = {
        ...searchSnapshot, ...presentation,
        actions: { ...trackViewActions, play: playSearchTrack, selectCategory: setSearchCategory, retry: search },
      };
      else if (route === 'home') props = {
        ...homeSnapshot, ...presentation, greeting: SESSION_GREETING,
        actions: { ...trackViewActions, play: playHomeTrack, navigate },
      };
      else if (route === 'now') props = {
        ...playerProps, track: expandedTrackSnapshot, promoteArtwork,
        collapse: () => navigate('collapse-now'), like: trackViewActions.like, add: trackViewActions.add,
      };
      else props = {
        ...collectionSnapshots[route], ...presentation, route,
        actions: {
          ...trackViewActions,
          play: (key) => playSavedTrack(route, key),
          browseFolder: settingsActions.browseFolder,
        },
      };
      const onFailure = (error) => {
        console.warn(`[${route}] React view failed, using the legacy view`, error);
        setReactRouteMode(route, 'legacy');
      };
      try {
        unmountReactView = mount(els.reactView, { ...props, onFailure });
        mountedReactRoute = route;
      } catch (error) {
        onFailure(error);
      }
    }
    return;
  }
  els.reactView.hidden = true;
  els.root.hidden = false;
  const html = route === 'home' ? homeView() : route === 'now' ? nowView() : route === 'search' ? searchView() : route === 'library' ? libraryView() : route === 'likes' ? likesView() : route === 'history' ? historyView() : route === 'playlists' ? playlistsView() : settingsView();
  els.root.innerHTML = html;
  bindView();
  els.root.querySelectorAll('.track-row').forEach(row => row.onclick = event => {
    if (!event.target.closest('button')) row.querySelector('[data-play]').click();
  });
  if (route === 'now') {
    const image = els.root.querySelector('.hero-art');
    const detachArtwork = image && promoteArtwork(image, image.dataset.highres);
    const detachProgress = bindLegacyPlayerControls(els.root, true);
    refreshLegacyControls(els.root, true);
    disconnectLegacyNow = () => { detachArtwork?.(); detachProgress?.(); };
  }
}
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
function renderPanel() {
  document.querySelector('.workspace').inert = compactContext.matches && state.panelOpen;
  for (const button of [...els.root.querySelectorAll('[data-context]'), ...els.legacyPlayer.querySelectorAll('#playerLyrics, #playerQueue')]) {
    const panel = button.dataset.context || (button.id === 'playerLyrics' ? 'lyrics' : 'queue');
    button.setAttribute('aria-expanded', String(state.panelOpen && state.panel === panel));
  }
  els.panel.inert = !state.panelOpen;
  els.panel.classList.toggle('open', state.panelOpen);
  els.panel.classList.toggle('collapsed', !state.panelOpen);
  document.querySelector('.app-shell')?.classList.toggle('panel-collapsed', !state.panelOpen);
  document.querySelectorAll('.panel-tab').forEach((tab) => { const active = tab.dataset.panel === state.panel; tab.classList.toggle('active', active); tab.setAttribute('aria-selected', String(active)); });
  renderPanelContent();
}
const reactPanelModes = { lyrics: 'react', queue: 'react' };
let mountedReactPanel;
let unmountReactPanel;
function setReactPanelMode(panel, mode) {
  if (!Object.hasOwn(reactPanelModes, panel)) return;
  reactPanelModes[panel] = mode === 'legacy' ? 'legacy' : 'react';
  if (state.panel === panel && state.panelOpen) renderPanelContent();
}
function renderPanelContent() {
  const panel = state.panelOpen ? state.panel : null;
  const bundle = window.SeynReactViews;
  const mount = reactPanelModes[panel] === 'react' &&
    (panel === 'lyrics' ? bundle?.mountLyrics : bundle?.mountQueue);
  if (unmountReactPanel && (!mount || mountedReactPanel !== panel)) {
    unmountReactPanel();
    unmountReactPanel = null;
    mountedReactPanel = null;
  }
  els.legacyPanel.hidden = !panel || Boolean(mount);
  els.reactPanel.hidden = !mount;
  if (!panel) {
    els.legacyPanel.replaceChildren();
    return;
  }
  if (!mount) {
    renderLegacyPanel(panel);
    return;
  }
  if (unmountReactPanel) return;
  els.legacyPanel.replaceChildren();
  const props = panel === 'lyrics'
    ? { ...lyricsSnapshot, cursor: lyricCursor, actions: lyricsPanelActions, scrollToLine: scrollLyricLine }
    : { ...queueSnapshot, icons, artUrl, fallbackArt: FALLBACK_ART, durationSeconds, formatTime, actions: queuePanelActions };
  const onFailure = (error) => {
    console.warn(`[${panel}] React panel failed, using the legacy panel`, error);
    setReactPanelMode(panel, 'legacy');
  };
  try {
    unmountReactPanel = mount(els.reactPanel, { ...props, onFailure });
    mountedReactPanel = panel;
  } catch (error) {
    onFailure(error);
  }
}
function renderLegacyPanel(panel) {
  if (panel === 'lyrics') {
    const { track, lines, text, status, sync } = lyricsSnapshot.getSnapshot();
    els.legacyPanel.innerHTML = track === null ? '<div class="empty"><div><strong>No track selected</strong><span>Lyrics will appear here.</span></div></div>' : status === 'loading' && !lines.length && !text ? '<p role="status">Loading lyrics…</p>' : status === 'error' ? '<p role="alert">Couldn’t load lyrics.</p><button class="retry-button" data-retry-lyrics>Try again</button>' : lines.length ? `<div class="lyrics">${lines.map((line, index) => { const start = Number(line.start); const seekable = Number.isFinite(start); return `<div class="lyric-line ${(sync ? index === state.activeLyricIndex : line.active) ? 'active' : ''}${seekable ? ' seekable' : ''}" data-lyric-index="${index}"${seekable ? ` data-lyric-start="${start}" role="button" tabindex="0" aria-label="Seek to ${escapeHtml(line.text)}"` : ''}>${escapeHtml(line.text)}</div>`; }).join('')}</div>` : text ? `<div class="lyrics"><div class="lyric-line active">${escapeHtml(text).replace(/\n/g, '<br>')}</div></div>` : '<div class="empty"><div><strong>Lyrics unavailable</strong><span>No lyrics were returned for this track.</span></div></div>';
    els.legacyPanel.querySelector('[data-retry-lyrics]')?.addEventListener('click', lyricsPanelActions.retry);
    els.legacyPanel.querySelectorAll('[data-lyric-start]').forEach((line) => {
      const seek = () => lyricsPanelActions.seek(Number(line.dataset.lyricStart));
      line.addEventListener('click', seek);
      line.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); seek(); } });
    });
    if (sync && state.activeLyricIndex >= 0) scrollLyricLine(legacyLyricLine(state.activeLyricIndex));
  } else {
    const { current, upcoming, label } = queueSnapshot.getSnapshot();
    const queueRow = (item, isCurrent = false) => `<div class="queue-row ${isCurrent ? 'current' : ''}" draggable="${isCurrent ? 'false' : 'true'}" data-queue-entry="${escapeHtml(item.entryId)}"><img src="${escapeHtml(artUrl(item.track, { compact: true }))}" alt=""><span class="queue-copy"><strong>${escapeHtml(item.track.title || 'Untitled')}</strong><small>${escapeHtml(item.track.artist || 'Unknown artist')}</small></span><span class="queue-duration">${durationSeconds(item.track) ? formatTime(durationSeconds(item.track)) : '—'}</span><button class="queue-remove" data-play-queue="${escapeHtml(item.entryId)}" aria-label="Play ${escapeHtml(item.track.title || 'track')}">${icon('next')}</button><button class="queue-remove" data-remove-queue="${escapeHtml(item.entryId)}" ${isCurrent ? 'disabled' : ''} aria-label="Remove ${escapeHtml(item.track.title || 'track')}">${icon('close')}</button></div>`;
    els.legacyPanel.innerHTML = `<div class="queue">${current ? `<div class="queue-section-label">${label}</div>${queueRow(current, true)}` : ''}<div class="queue-heading"><span>Up next · ${upcoming.length}</span><span><button data-add-queue>+ Add</button> <button data-clear-queue>Clear</button></span></div>${upcoming.length ? upcoming.map((item) => queueRow(item)).join('') : '<div class="queue-empty"><strong>Nothing queued</strong><span>Add tracks from search or your library.</span></div>'}</div>`;
    bindQueue();
  }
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
    state.position = els.player.currentTime || 0;
    updatePlaybackProgress();
    updateLyricCursor();
  },
  volume(value, expanded) {
    if (expanded) playback.volume(value);
    else settingsActions.setVolume(value);
  },
};
const playerProps = { controls: playerControlsSnapshot, connectProgress, icons, fallbackArt: FALLBACK_ART, actions: playerActions };

let compactPlayerMode = 'react';
let unmountCompactPlayer;
let disconnectLegacyPlayer;
function setCompactPlayerMode(mode) {
  compactPlayerMode = mode === 'legacy' ? 'legacy' : 'react';
  renderCompactPlayer();
}
function renderCompactPlayer() {
  const mount = compactPlayerMode === 'react' && window.SeynReactViews?.mountCompactPlayer;
  if (mount && unmountCompactPlayer) return;
  if (unmountCompactPlayer) {
    unmountCompactPlayer();
    unmountCompactPlayer = null;
  }
  els.legacyPlayer.hidden = Boolean(mount);
  els.reactPlayer.hidden = !mount;
  if (mount) {
    disconnectLegacyPlayer?.();
    disconnectLegacyPlayer = null;
    els.legacyPlayer.replaceChildren();
    const onFailure = (error) => {
      console.warn('[compact player] React failed, using the legacy player', error);
      setCompactPlayerMode('legacy');
    };
    try {
      unmountCompactPlayer = mount(els.reactPlayer, {
        ...playerProps, track: compactTrackSnapshot, expand: () => navigate('now'), onFailure,
      });
    } catch (error) {
      onFailure(error);
    }
  } else {
    if (!disconnectLegacyPlayer) {
      els.legacyPlayer.replaceChildren(document.getElementById('legacyPlayerTemplate').content.cloneNode(true));
      els.legacyPlayer.querySelectorAll('[data-icon]').forEach((node) => { node.innerHTML = icon(node.dataset.icon); });
      els.legacyPlayer.querySelector('#miniPlayer').addEventListener('click', () => navigate('now'));
      disconnectLegacyPlayer = bindLegacyPlayerControls(els.legacyPlayer, false);
    }
    refreshLegacyControls(els.legacyPlayer, false);
  }
}
function bindLegacyPlayerControls(host, expanded) {
  const seek = host.querySelector(expanded ? '#heroSeek' : '#seek');
  if (!seek) return;
  const [elapsed, duration] = host.querySelectorAll(expanded ? '.progress-labels span' : '#elapsed, #duration');
  seek.addEventListener('input', () => playerActions.seek(seek.valueAsNumber));
  host.querySelector(expanded ? '#expandedVolume' : '#volume').addEventListener('input', (event) => {
    playerActions.volume(event.target.value, expanded);
  });
  for (const name of ['toggle', 'previous', 'next', 'shuffle', 'repeat', 'mute']) {
    const button = host.querySelector(name === 'mute' && !expanded ? '#muteButton' : `[data-action="${name}"]`);
    button.addEventListener('click', playerActions[name]);
  }
  for (const panel of ['lyrics', 'queue']) {
    const button = host.querySelector(expanded ? `[data-context="${panel}"]` : panel === 'lyrics' ? '#playerLyrics' : '#playerQueue');
    button.addEventListener('click', () => playerActions.panel(panel, button));
  }
  return connectProgress(seek, elapsed, duration);
}
function refreshLegacyControls(host, expanded) {
  const play = host.querySelector('[data-action="toggle"]');
  if (!play) return;
  if (!expanded) {
    const track = compactTrackSnapshot.getSnapshot();
    const image = host.querySelector('#miniArt');
    if (image.dataset.source !== track.artwork) {
      image.dataset.source = track.artwork;
      image.src = track.artwork;
    }
    image.alt = track.artworkAlt;
    host.querySelector('#miniTitle').textContent = track.title;
    host.querySelector('#miniArtist').textContent = track.subtitle;
  }
  const controls = playerControlsSnapshot.getSnapshot();
  const playLabel = controls.playing ? 'Pause' : 'Play';
  if (play.ariaLabel !== playLabel) {
    play.ariaLabel = playLabel;
    play.innerHTML = icon(controls.playing ? 'pause' : 'play');
  }
  const mute = host.querySelector(expanded ? '[data-action="mute"]' : '#muteButton');
  const muteLabel = controls.muted ? 'Unmute' : 'Mute';
  if (mute.ariaLabel !== muteLabel) {
    mute.ariaLabel = muteLabel;
    mute.innerHTML = icon(controls.muted ? 'mute' : 'volume');
  }
  const volume = host.querySelector(expanded ? '#expandedVolume' : '#volume');
  const value = controls.muted ? 0 : controls.volume;
  volume.value = value;
  setRange(volume, value, 1);
  const shuffle = host.querySelector('[data-action="shuffle"]');
  shuffle.classList.toggle('active', controls.shuffle);
  shuffle.setAttribute('aria-pressed', String(controls.shuffle));
  const repeat = host.querySelector('[data-action="repeat"]');
  repeat.classList.toggle('active', controls.repeat !== 'off');
  repeat.setAttribute('aria-pressed', String(controls.repeat !== 'off'));
  repeat.title = repeat.ariaLabel = 'Repeat ' + controls.repeat;
  repeat.innerHTML = icon(controls.repeat === 'one' ? 'repeatOne' : 'repeat');
  for (const panel of ['lyrics', 'queue']) {
    const button = host.querySelector(expanded ? `[data-context="${panel}"]` : panel === 'lyrics' ? '#playerLyrics' : '#playerQueue');
    button.setAttribute('aria-expanded', String(controls.openPanel === panel));
  }
}
function renderPlayer() {
  if (disconnectLegacyPlayer) refreshLegacyControls(els.legacyPlayer, false);
  if (disconnectLegacyNow) refreshLegacyControls(els.root, true);
  els.likeCount.textContent = state.liked.length;
}
function render() { renderView(); renderPanel(); renderCompactPlayer(); renderPlayer(); }

function findSong(key) { return [state.currentSong, ...state.songs, ...state.videos, ...state.searchResults, ...state.likedSongs, ...state.history, ...state.recommendations, ...state.similarSongs, ...state.playlists.flatMap((p) => p.songs || [])].filter(Boolean).find((song) => trackKey(song) === key); }
const trackViewActions = {
  like: (key) => toggleLike(findSong(key)),
  add: (key) => addToPlaylist(findSong(key)),
};
function toggleLike(song) { if (!song) return; const key = trackKey(song); const liked = state.liked.includes(key); commit((s) => { s.liked = liked ? s.liked.filter((id) => id !== key) : [...s.liked, key]; s.likedSongs = liked ? s.likedSongs.filter((item) => trackKey(item) !== key) : [...s.likedSongs.filter((item) => trackKey(item) !== key), { ...song }]; }, true); saveSettings({ liked: state.liked, likedSongs: state.likedSongs }); }
function playlistRowActions(i, size, title) {
  const name = escapeHtml(title || 'track');
  return `<div class="playlist-actions">
    <button data-playlist-up="${i}" aria-label="Move ${name} up" ${i === 0 ? 'disabled' : ''}>${icon('down')}</button>
    <button data-playlist-down="${i}" aria-label="Move ${name} down" ${i === size - 1 ? 'disabled' : ''}>${icon('down')}</button>
    <button data-playlist-remove="${i}" aria-label="Remove ${name} from playlist">${icon('close')}</button>
  </div>`;
}

function selectedPlaylist() {
  return state.playlists.find((playlist) => playlist.id === state.selectedPlaylistId);
}
function focusPlaylistControl(...selectors) {
  const focus = () => {
    if (state.currentView !== 'playlists') return;
    const container = mountedReactRoute === 'playlists' ? els.reactView : els.root;
    selectors.map((selector) => container.querySelector(selector)).find(Boolean)?.focus();
  };
  if (mountedReactRoute === 'playlists') requestAnimationFrame(focus);
  else focus();
}
function openPlaylist(id) {
  playlists.select(id);
  render();
}
function backFromPlaylist() {
  const id = state.selectedPlaylistId;
  playlists.select(null);
  render();
  focusPlaylistControl(`[data-open-playlist="${CSS.escape(id)}"]`);
}
function editPlaylistTracks(index, offset) {
  const playlist = selectedPlaylist();
  if (!playlist || !playlists.editTracks(playlist.id, index, offset)) return;
  render();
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

function bindPlaylistDrag() {
  const workspace = document.getElementById('viewRoot');
  const dragType = 'application/x-seyn-playlist-track';
  let drag;
  workspace.addEventListener('dragstart', (event) => {
    drag = null;
    const row = event.target.closest('.playlist-detail [data-track-index]');
    if (!row || !event.dataTransfer) return;
    const playlist = selectedPlaylist();
    const index = Number(row.dataset.trackIndex);
    if (!playlist?.songs?.[index]) return;
    drag = { id: playlist.id, index, track: playlist.songs[index] };
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(dragType, trackKey(drag.track));
  });
  workspace.addEventListener('dragover', (event) => {
    if (!drag || !event.dataTransfer?.types.includes(dragType) || !event.target.closest('.playlist-detail [data-track-index]')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  });
  workspace.addEventListener('dragend', () => { drag = null; });
  workspace.addEventListener('drop', (event) => {
    const row = event.target.closest('.playlist-detail [data-track-index]');
    const source = drag;
    drag = null;
    if (!row || !source || source.id !== state.selectedPlaylistId ||
        event.dataTransfer?.getData(dragType) !== trackKey(source.track)) return;
    event.preventDefault();
    const offset = Number(row.dataset.trackIndex) - source.index;
    if (offset && playlists.editTracks(source.id, source.index, offset, source.track)) render();
  });
}

function playlistDialog(title, contents) {
  const dialog = document.createElement('dialog');
  dialog.id = 'playlistDialog';
  dialog.setAttribute('aria-labelledby', 'playlistHeading');
  dialog.innerHTML = `<h2 id="playlistHeading">${escapeHtml(title)}</h2>${contents}
    <button data-playlist-cancel>Cancel</button>`;
  dialog.querySelector('[data-playlist-cancel]').onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  dialog.onkeydown = event => event.stopPropagation();
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

function addToPlaylist(song) {
  if (song) createPlaylist(song);
}
function createPlaylist(song = null) {
  const choices = song ? state.playlists.map(p => {
    const added = p.songs.some(item => trackKey(item) === trackKey(song));
    return `<button data-pick-playlist="${escapeHtml(p.id)}" ${added ? 'disabled' : ''}>${escapeHtml(p.name)}${added ? ' · Added' : ''}</button>`;
  }).join('') : '';
  const dialog = playlistDialog(song ? 'Add to playlist' : 'New playlist', `
    ${choices ? `<div class="playlist-choices">${choices}</div>` : ''}
    <form><input id="playlistName" aria-label="Playlist name" placeholder="Playlist name" required pattern=".*\\S.*">
      <button data-create-playlist>Create${song ? ' and add' : ''}</button></form>`);
  function finish() {
    dialog.close();
    if (state.currentView === 'playlists') render();
  }
  dialog.querySelectorAll('[data-pick-playlist]').forEach(button => {
    button.onclick = () => {
      if (playlists.add(button.dataset.pickPlaylist, song)) finish();
    };
  });
  dialog.querySelector('form').onsubmit = event => {
    event.preventDefault();
    const name = dialog.querySelector('#playlistName').value.trim();
    if (playlists.create(name, song)) finish();
  };
}

function deletePlaylist() {
  const playlist = state.playlists.find(p => p.id === state.selectedPlaylistId);
  if (!playlist) return;
  const dialog = playlistDialog(`Delete “${playlist.name}”?`, '<p>Your music files will stay on disk.</p><button data-confirm-delete>Delete playlist</button>');
  dialog.querySelector('[data-playlist-cancel]').focus();
  dialog.querySelector('[data-confirm-delete]').onclick = () => {
    if (!playlists.remove(playlist.id)) return;
    dialog.close();
    render();
    focusPlaylistControl('[data-new-playlist]');
  };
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
  render();
  updateTheme(artworkSources(song).high);
  void fetchLyrics(song);
}

async function fetchLyrics(song) {
  if (!song?.videoId || song.source !== 'youtube-music') return;
  const token = ++state.lyricsToken;
  publishState({ lyricsStatus: 'loading' });
  refreshLegacyLyrics();
  try {
    const result = await metadata.lyrics(song.videoId, song.source);
    if (token !== state.lyricsToken || state.currentSong !== song) return;
    const value = typeof result.value === 'string' ? { lyrics: result.value, lines: [] } : (result.value || {});
    song.lyrics = String(value.lyrics || '');
    song.lyricsLines = Array.isArray(value.lines) ? value.lines : [];
    updateLyricCursor();
    publishState({ lyricsStatus: 'ready' });
    refreshLegacyLyrics();
  } catch {
    if (token !== state.lyricsToken || state.currentSong !== song) return;
    song.lyrics = '';
    song.lyricsLines = emptyLyricLines;
    setLyricCursor(-1);
    publishState({ lyricsStatus: 'error' });
    refreshLegacyLyrics();
  }
}
const lyricsPanelActions = {
  retry: () => fetchLyrics(state.currentSong),
  seek: (seconds) => playback.seek(seconds),
};
function refreshLegacyLyrics() {
  if (state.panelOpen && state.panel === 'lyrics' && !unmountReactPanel) renderLegacyPanel('lyrics');
}
function legacyLyricLine(index) {
  return els.legacyPanel.querySelector(`[data-lyric-index="${index}"]`);
}
function scrollLyricLine(line) {
  line?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' });
}
function setLyricCursor(index) {
  const previous = state.activeLyricIndex;
  if (previous === index) return;
  state.activeLyricIndex = index;
  lyricCursorListeners.forEach((listener) => listener());
  if (state.syncLyrics && state.panelOpen && state.panel === 'lyrics' && !unmountReactPanel) {
    legacyLyricLine(previous)?.classList.remove('active');
    const active = legacyLyricLine(index);
    active?.classList.add('active');
    scrollLyricLine(active);
  }
}
function updateLyricCursor() {
  const lines = state.currentSong?.lyricsLines || emptyLyricLines;
  setLyricCursor(lines.findLastIndex((line) => Number(line.start) <= state.position));
}
async function refreshRecommendations() {
  if (state.recommendations.length || state.recommendationToken) return;
  const token = ++state.recommendationToken;
  const queries = state.history.length ? [`${state.history[0].artist || state.history[0].title} similar songs`] : ['indie music discoveries', 'popular songs'];
  try { const batches = await Promise.all(queries.map((query) => metadata.search(query, 'youtube-music', 'recommendations'))); if (token !== state.recommendationToken) return; publishState({ recommendations: dedupe(batches.flatMap((result) => result.value || [])).slice(0, 18) }); render(); } catch { if (token === state.recommendationToken) { publishState({ recommendations: [] }); render(); } }
}
async function search() {
  const query = state.query.trim(); if (!query) return;
  const source = state.searchCategory === 'videos' ? 'youtube' : 'youtube-music';
  const token = requestId('search');
  metadata.cancelKind('search');
  publishState({ activeSearchToken: token, searchStatus: 'loading', searchResults: [] });
  render();
  try {
    const result = await metadata.search(query, source, 'search');
    if (state.activeSearchToken !== token) return;
    publishState({ searchResults: result.value || [], searchStatus: 'ready' });
  } catch {
    if (state.activeSearchToken !== token) return;
    publishState({ searchStatus: 'error' });
  }
  render();
}
function setSearchCategory(category) {
  publishState({ searchCategory: category });
  if (state.query.trim()) search();
  else render();
}
function resetSearch(query) {
  publishState({ activeSearchToken: null, searchResults: [], searchStatus: 'idle', query });
  els.clearSearch.hidden = !query;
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
  render();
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
    els.player.pause();
    publishState({ playing: false, playbackStatus: 'ended' });
    refreshLegacyQueueLabel();
    renderPlayer();
  }
}
function previousTrack() { const previous = state.queue.previous(); if (previous) playEntry(previous); }
function updateTheme(source = artworkSources(state.currentSong || {}).high) { if (!themeController) return; themeController.cancel(); themeController.applyArtwork(source || FALLBACK_ART, state.theme).then((result) => { if (!result?.stale) { state.palette = result.palette; } }).catch(() => {}); }
let previousScrollTop = 0;
function navigate(route) {
  let { previousView, panelOpen } = state;
  if (route === 'now' && state.currentView !== 'now') {
    previousScrollTop = els.viewRoot.scrollTop;
    els.viewRoot.scrollTop = 0;
    previousView = state.currentView;
    panelOpen = Boolean(state.currentSong) && !compactContext.matches;
  } else if (compactContext.matches) {
    panelOpen = false;
  }
  publishState({ previousView, panelOpen, currentView: route === 'collapse-now' ? previousView : route });
  render();
  if (route === 'collapse-now') {
    const restore = () => { els.viewRoot.scrollTop = previousScrollTop; };
    // React mounts asynchronously. Wait for the previous view to have scrollable content.
    if (els.reactView.hidden || els.reactView.firstElementChild) restore();
    else {
      const observer = new MutationObserver(() => {
        observer.disconnect();
        if (state.currentView === previousView) restore();
      });
      observer.observe(els.reactView, { childList: true });
    }
  }
  if (route === 'search') els.search.focus();
}
function setPanel(panel) { publishState({ panel, panelOpen: true }); renderPanel(); }
let contextTrigger;
function closePanel() {
  publishState({ panelOpen: false });
  renderPanel();
  const fallback = state.currentView === 'now'
    ? document.querySelector('.now-panel-actions [data-context="' + state.panel + '"]')
    : document.getElementById(state.panel === 'lyrics' ? 'playerLyrics' : 'playerQueue');
  (contextTrigger?.isConnected && contextTrigger.offsetWidth ? contextTrigger : fallback)?.focus();
}
function togglePanel(panel, trigger) {
  contextTrigger = trigger;
  if (state.panelOpen && state.panel === panel) closePanel();
  else {
    setPanel(panel);
    els.panel.querySelector('.panel-tab.active')?.focus();
  }
}

function publishQueueChange() {
  // The model mutates in place. Notify subscribers after a completed queue action.
  publishState({});
  if (state.panelOpen && state.panel === 'queue' && !unmountReactPanel) renderLegacyPanel('queue');
}
function refreshLegacyQueueLabel() {
  if (!state.panelOpen || state.panel !== 'queue' || unmountReactPanel) return;
  const label = els.legacyPanel.querySelector('.queue-section-label');
  if (label) label.textContent = queueSnapshot.getSnapshot().label;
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
function bindQueue() {
  for (const button of els.legacyPanel.querySelectorAll('[draggable="true"] [data-play-queue]')) {
    button.title = 'Play · Alt + Up or Down to reorder';
    button.setAttribute('aria-keyshortcuts','Alt+ArrowUp Alt+ArrowDown');
    button.onkeydown = event => {
      if (!event.altKey || !['ArrowUp','ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      const id = button.dataset.playQueue;
      if (queuePanelActions.moveRelative(id, event.key === 'ArrowUp' ? -1 : 1)) {
        els.legacyPanel.querySelector('[data-play-queue="' + id + '"]')?.focus();
      }
    };
  }
  els.legacyPanel.querySelectorAll('[data-play-queue]').forEach((button) => button.addEventListener('click', () => queuePanelActions.play(button.dataset.playQueue)));
  els.legacyPanel.querySelectorAll('[data-remove-queue]').forEach((button) => button.addEventListener('click', () => queuePanelActions.remove(button.dataset.removeQueue)));
  els.legacyPanel.querySelector('[data-add-queue]')?.addEventListener('click', queuePanelActions.add);
  els.legacyPanel.querySelector('[data-clear-queue]')?.addEventListener('click', queuePanelActions.clear);
  let draggedEntry;
  els.legacyPanel.querySelectorAll('.queue-row[draggable="true"]').forEach((row) => {
    row.addEventListener('dragstart', () => { draggedEntry = row; row.classList.add('dragging'); });
    row.addEventListener('dragend', () => { draggedEntry?.classList.remove('dragging'); draggedEntry = null; });
    row.addEventListener('dragover', (event) => { if (draggedEntry) event.preventDefault(); });
    row.addEventListener('drop', (event) => {
      if (!draggedEntry) return;
      event.preventDefault();
      draggedEntry.classList.remove('dragging');
      queuePanelActions.move(draggedEntry.dataset.queueEntry, row.dataset.queueEntry);
      draggedEntry = null;
    });
  });
}
function openQueuePicker() {
  const tracks = dedupe([...state.searchResults, ...state.songs, ...state.likedSongs, ...state.history,
    ...state.playlists.flatMap(p => p.songs), ...state.recommendations]);
  if (!tracks.length) { navigate('search'); els.search.focus(); return; }
  const dialog = document.createElement('dialog');
  dialog.className = 'queue-picker';
  dialog.setAttribute('aria-label', 'Add to queue');
  dialog.innerHTML = '<form method="dialog"><h2>Add to queue</h2><select aria-label="Track"></select><button value="cancel">Cancel</button><button value="next">Play next</button><button value="add">Add</button></form>';
  const select = dialog.querySelector('select');
  tracks.forEach(song => select.add(new Option(song.title + ' · ' + song.artist)));
  dialog.onclose = () => {
    const song = tracks[select.selectedIndex];
    if (dialog.returnValue === 'next') state.queue.playNext(song);
    if (dialog.returnValue === 'add') state.queue.add(song);
    dialog.remove();
    if (dialog.returnValue === 'next' || dialog.returnValue === 'add') publishQueueChange();
  };
  document.body.append(dialog);
  dialog.showModal();
}
function bindView() {
  els.root.querySelectorAll('[data-route]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.route)));
  els.root.querySelectorAll('[data-play]').forEach((button) => button.addEventListener('click', () => {
    const row = button.closest('[data-track-index]');
    if (row) playPlaylistTrack(Number(row.dataset.trackIndex));
    else if (Object.hasOwn(collectionFields, state.currentView)) playSavedTrack(state.currentView, button.dataset.play);
    else if (state.currentView === 'search') playSearchTrack(button.dataset.play);
    else if (state.currentView === 'home') {
      const buttons = button.closest('.content-section').querySelectorAll('[data-play]');
      playHomeTrack(button.dataset.play, Array.from(buttons, (node) => node.dataset.play));
    } else playSong(findSong(button.dataset.play));
  }));
  els.root.querySelectorAll('[data-like]').forEach((button) => button.addEventListener('click', (event) => { event.stopPropagation(); trackViewActions.like(button.dataset.like); }));
  els.root.querySelectorAll('[data-add-playlist]').forEach((button) => button.addEventListener('click', (event) => { event.stopPropagation(); trackViewActions.add(button.dataset.addPlaylist); }));
  els.root.querySelectorAll('[data-category]').forEach((button) => button.addEventListener('click', () => setSearchCategory(button.dataset.category)));
  els.root.querySelector('[data-collapse-now]')?.addEventListener('click', () => navigate('collapse-now'));
  els.root.querySelector('[data-new-playlist]')?.addEventListener('click', () => createPlaylist());
  els.root.querySelector('[data-delete-playlist]')?.addEventListener('click', deletePlaylist);
  els.root.querySelector('[data-playlist-back]')?.addEventListener('click', backFromPlaylist);
  for (const [action, offset] of [['up', -1], ['down', 1], ['remove', 0]]) {
    const attr = 'data-playlist-' + action;
    els.root.querySelectorAll(`[${attr}]`).forEach(button => button.addEventListener('click', event => {
      event.stopPropagation();
      editPlaylistTracks(Number(button.getAttribute(attr)), offset);
    }));
  }
  els.root.querySelectorAll('[data-open-playlist]').forEach((button) => button.addEventListener('click', () => openPlaylist(button.dataset.openPlaylist)));
  els.root.querySelector('[data-retry-search]')?.addEventListener('click', search);
  els.root.querySelector('[data-browse-folder]')?.addEventListener('click', settingsActions.browseFolder);
  els.root.querySelector('[data-clear-cache]')?.addEventListener('click', settingsActions.clearCache);
  els.root.querySelector('[data-clear-history]')?.addEventListener('click', settingsActions.clearHistory);
  els.root.querySelector('#themeSelect')?.addEventListener('change', (event) => settingsActions.setTheme(event.target.value));
  els.root.querySelector('#settingsVolume')?.addEventListener('input', (event) => settingsActions.setVolume(event.target.value));
  els.root.querySelector('#syncLyricsSetting')?.addEventListener('change', (event) => settingsActions.setSyncLyrics(event.target.checked));
  els.root.querySelector('#autoReplaySetting')?.addEventListener('change', (event) => settingsActions.setAutoReplay(event.target.checked));
}
function toggleMute() {
  const muted = !state.muted;
  els.player.volume = muted ? 0 : state.volume;
  publishState({ muted });
  renderPlayer();
}
function toggleShuffle() {
  state.queue.setShuffle(!state.queue.shuffle);
  publishState({});
  render();
}

function bindGlobal() {
  compactContext.addEventListener('change', () => {
    const hadContextFocus = els.panel.contains(document.activeElement);
    if (compactContext.matches && state.panelOpen) {
      if (hadContextFocus) closePanel();
      else { publishState({ panelOpen: false }); renderPanel(); }
    } else renderPanel();
  });
  for (const button of document.querySelectorAll('.nav-item')) {
    const label = button.textContent.trim().replace(/\s*\d+$/, '');
    button.title = label;
    button.setAttribute('aria-label', label);
  }
  document.querySelectorAll('.sidebar [data-route], .topbar [data-route]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.route)));
  document.querySelectorAll('.panel-tab').forEach((button) => button.addEventListener('click', () => setPanel(button.dataset.panel)));
  document.getElementById('closeContextPanel').addEventListener('click', closePanel);
  els.panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); closePanel(); }
  });
  els.search.addEventListener('input', () => { resetSearch(els.search.value); if (state.currentView !== 'search') state.currentView = 'search'; renderView(); });
  els.search.addEventListener('keydown', (event) => { if (event.key === 'Enter') search(); });
  els.clearSearch.addEventListener('click', () => { els.search.value = ''; metadata.cancelKind('search'); resetSearch(''); render(); });
  els.player.addEventListener('timeupdate', () => {
    state.position = els.player.currentTime || 0;
    state.duration = Number.isFinite(els.player.duration) ? els.player.duration : state.duration;
    updatePlaybackProgress();
    updateLyricCursor();
  });
  els.player.addEventListener('loadedmetadata', () => {
    state.duration = els.player.duration || durationSeconds(state.currentSong);
    updatePlaybackProgress();
  });
  els.player.addEventListener('ended', () => nextTrack({ automatic: true }));
  els.panel.querySelector('.panel-tabs').addEventListener('keydown', event => {
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    setPanel(state.panel === 'lyrics' ? 'queue' : 'lyrics');
    els.panel.querySelector('.panel-tab.active').focus();
  });
  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (state.currentView === 'now') navigate('search');
      else els.search.focus();
      return;
    }
    if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
    const active = document.activeElement;
    const typing = active && (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(active.tagName) || active.isContentEditable);
    if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const offset = event.key === 'ArrowRight' ? 5 : -5;
      playerActions.seek((Number(els.player.currentTime) || 0) + offset);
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
  state.songs = await api.getLocalSongs(); state.volume = Math.max(0, Math.min(1, state.volume)); els.player.volume = state.volume;
  try { const cacheFiles = await api.getCacheFiles(); state.cacheInfo = `${Array.isArray(cacheFiles) ? cacheFiles.length : 0} cached files`; } catch { state.cacheInfo = 'Cache information unavailable'; }
  playback = window.SeynPlayback.createPlaybackController({
    audio: els.player, api, state, queue: state.queue,
    setState(update) {
      const next = typeof update === 'function' ? update(state) : update;
      const labelChanged = next.playing !== state.playing || next.playbackStatus !== state.playbackStatus;
      publishState(next);
      if (labelChanged) refreshLegacyQueueLabel();
      renderPlayer();
      updatePlaybackProgress();
    },
    emitMetric: emitPerformanceMetric, performanceNow, onTrackReady: trackReady, onError: () => render(),
  });
  bindGlobal(); bindPlaylistDrag(); render(); refreshRecommendations();
}
bootstrap();
