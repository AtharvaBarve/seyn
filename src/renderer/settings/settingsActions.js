(function exposeSettings(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SeynSettings = api;
}(typeof window !== 'undefined' ? window : globalThis, () => {
  function createSettingsActions({ state, api, publish, applyTheme, setVolume }) {
    function persist(patch) {
      void api.setSettings(patch).catch((error) => console.warn('[settings] save failed', error));
    }

    function setAutoReplay(autoReplay) {
      state.queue.setRepeat(autoReplay ? 'one' : 'off');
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
      setAutoReplay,
      toggleRepeat() {
        setAutoReplay(!state.autoReplay);
      },
      setSyncLyrics(syncLyrics) {
        publish({ syncLyrics });
        persist({ syncLyrics });
      },
      async browseFolder() {
        try {
          const songs = await api.browseMusicFolder();
          if (songs == null) return;
          const { musicFolder } = await api.getSettings();
          publish({ songs, musicFolder });
        } catch (error) {
          console.warn('[settings] could not change music folder', error);
        }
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
