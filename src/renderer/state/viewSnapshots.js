(function expose(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SeynSnapshots = api;
}(typeof window !== 'undefined' ? window : globalThis, () => {
  function create({ store, trackKey, sortedHistory, artUrl, artworkSources }) {
    const settingsSnapshot = store.selectSnapshot(({ theme, appearanceStyle, volume, autoReplay, syncLyrics, musicFolder, cacheInfo, history }) => ({
      theme, appearanceStyle, volume, autoReplay, syncLyrics, musicFolder, cacheInfo, history,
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
        const historySort = route === 'history' ? current.historySort : undefined;
        const tracks = historySort ? sortedHistory(current.history, historySort) : current[field];
        return { tracks, historySort, libraryStatus: route === 'library' ? current.libraryStatus : undefined, ...indicators(tracks, current) };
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
    const libraryShelf = createShelfSelector(10);
    const knownVideoIds = new WeakMap();
    function videoIds(tracks) {
      if (!knownVideoIds.has(tracks)) knownVideoIds.set(tracks, new Set(tracks.map(track => track.videoId)));
      return knownVideoIds.get(tracks);
    }
    const homeIndicators = createCollectionIndicatorSelector();
    const homeSnapshot = store.selectSnapshot((current) => {
      const { history, likedSongs, recommendations, recommendationKind, songs, currentSong } = current;
      const continueListening = continueListeningShelf(null, history);
      const excluded = currentSong && trackKey(currentSong);
      const candidates = recommendationKind === 'personalized'
        ? recommendations.filter(track => !videoIds(history).has(track.videoId) && !videoIds(likedSongs).has(track.videoId))
        : recommendations;
      const recommendedTracks = madeForYouShelf(excluded, candidates);
      const tracks = recommendedTracks.length ? recommendedTracks : libraryShelf(excluded, songs);
      return {
        continueListening, tracks,
        hasLocalSongs: songs.length > 0,
        recommendationKind: recommendedTracks.length ? recommendationKind : null,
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
    const playerControlsSnapshot = store.selectSnapshot(({ playing, queue, autoReplay, volume, muted, panelOpen, panel }) => ({
      playing, shuffle: queue.shuffle, autoReplay, volume, muted, openPanel: panelOpen ? panel : null,
    }));
    const compactTrackSnapshot = store.selectSnapshot(({ currentSong, playbackStatus, playbackError }) => ({
      title: currentSong?.title || 'Nothing playing',
      artworkAlt: currentSong?.title || '',
      artwork: artUrl(currentSong, { size: 'compact' }),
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
    return { settingsSnapshot, playlistSnapshot, collectionSnapshots, searchSnapshot, homeSnapshot, queueSnapshot, playerControlsSnapshot, compactTrackSnapshot, expandedTrackSnapshot };
  }
  return { create };
}));
