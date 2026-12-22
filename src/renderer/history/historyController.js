(function expose(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.SeynHistory = api;
}(typeof window !== "undefined" ? window : globalThis, () => {
  function create({ state, publishState, saveSettings, trackKey, playlists, dedupe }) {
    const historyTitleOrder = new WeakMap();
    const historyTitleCollator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
    function sortedHistory(history, sort) {
      if (sort !== 'title') return history;
      if (!historyTitleOrder.has(history)) {
        const sorted = [...history].sort((a, b) => historyTitleCollator.compare(a.title || '', b.title || ''));
        historyTitleOrder.set(history, sorted);
      }
      return historyTitleOrder.get(history);
    }
    function withoutHistoryEntry(song) {
      if (!song?.historyEntryId) return song;
      const { historyEntryId, playedAt, ...track } = song;
      return track;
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
    function recordTrack(song, id) {
      if (recordedRequest !== id) {
        recordedRequest = id;
        const key = trackKey(song);
        upgradeSavedArtwork(song);
        state.playCounts[key] = (state.playCounts[key] || 0) + 1;
        if (state.history.some(item => trackKey(item) === key)) {
          saveSettings({ playCounts: state.playCounts });
        } else {
          const history = [{ ...song, id: key, historyEntryId: id, playedAt: Date.now() }, ...state.history];
          publishState({ history });
          saveSettings({ history, playCounts: state.playCounts });
        }
      }
    }
    function restore(savedHistory) {
      const history = dedupe([...savedHistory].reverse()).reverse();
      if (history.length !== savedHistory.length) saveSettings({ history });
      return history;
    }
    return { sortedHistory, withoutHistoryEntry, upgradeSavedArtwork, recordTrack, restore };
  }
  return { create };
}));
