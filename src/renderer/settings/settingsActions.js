(function exposeSettings(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SeynSettings = api;
}(typeof window !== 'undefined' ? window : globalThis, () => {
  function createSettingsActions({ state, api, publish, applyTheme, setVolume }) {
    function persist(patch) {
      void api.setSettings(patch).catch((error) => console.warn('[settings] save failed', error));
    }

    function setRepeat(mode) {
      const autoReplay = mode !== 'off';
      state.queue.setRepeat(mode);
      publish({ autoReplay });
      persist({ autoReplay });
    }

    return {
      setTheme(theme) {
        publish({ theme });
        persist({ theme });
        applyTheme(theme);
      },
      setVolume(value) {
        setVolume(value);
        persist({ volume: state.volume });
      },
      setAutoReplay(enabled) {
        setRepeat(enabled ? 'all' : 'off');
      },
      cycleRepeat() {
        const nextMode = { off: 'all', all: 'off' };
        setRepeat(nextMode[state.queue.repeat]);
      },
      setSyncLyrics(syncLyrics) {
        publish({ syncLyrics });
        persist({ syncLyrics });
      },
      async browseFolder() {
        const songs = await api.browseMusicFolder();
        if (songs == null) return;
        const { musicFolder } = await api.getSettings();
        publish({ songs, musicFolder });
      },
      async clearCache() {
        await api.clearCache([state.currentSong?.videoId].filter(Boolean));
        const files = await api.getCacheFiles();
        publish({ cacheInfo: `${files.length} cached files` });
      },
      clearHistory() {
        const cleared = { history: [], playCounts: {} };
        publish(cleared);
        persist(cleared);
      },
    };
  }

  return { createSettingsActions };
}));
