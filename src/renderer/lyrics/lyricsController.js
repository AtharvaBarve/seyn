(function expose(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.SeynLyrics = api;
}(typeof window !== "undefined" ? window : globalThis, () => {
  function create({ state, store, metadata, publishState, trackKey, seek }) {
    let lyricsToken = 0;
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
    async function fetchLyrics(song) {
      if (!song?.videoId || song.source !== 'youtube-music') return;
      const token = ++lyricsToken;
      publishState({ lyricsStatus: 'loading' });
      try {
        const result = await metadata.lyrics(song.videoId, song.source);
        if (token !== lyricsToken || state.currentSong !== song) return;
        const value = typeof result.value === 'string' ? { lyrics: result.value, lines: [] } : (result.value || {});
        song.lyrics = String(value.lyrics || '');
        song.lyricsLines = Array.isArray(value.lines) ? value.lines : [];
        updateLyricCursor();
        publishState({ lyricsStatus: 'ready' });
      } catch {
        if (token !== lyricsToken || state.currentSong !== song) return;
        song.lyrics = '';
        song.lyricsLines = emptyLyricLines;
        setLyricCursor(-1);
        publishState({ lyricsStatus: 'error' });
      }
    }
    const lyricsPanelActions = {
      retry: () => fetchLyrics(state.currentSong),
      seek: (seconds) => seek(seconds),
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
    function reset() {
      metadata.cancelKind('lyrics');
      lyricsToken++;
      state.lyricsStatus = 'idle';
      setLyricCursor(-1);
    }
    return { lyricsSnapshot, lyricCursor, lyricsPanelActions, scrollLyricLine, updateLyricCursor, reset, fetchLyrics };
  }
  return { create };
}));
