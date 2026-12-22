(function exposeSettings(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SeynSettings = api;
}(typeof window !== 'undefined' ? window : globalThis, () => {
  function createSettingsActions({ state, api, trackKey, publish, applyTheme, applyAppearanceStyle, setVolume, persist }) {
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
      async setAppearanceStyle(appearanceStyle) {
        if (appearanceStyle !== 'seyn' && appearanceStyle !== 'warm') return;
        if (await persist({ appearanceStyle })) {
          applyAppearanceStyle(appearanceStyle);
          publish({ appearanceStyle });
        }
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
          publish({ storageError: 'Couldn’t open the selected music folder. Check access to the folder and try again.' });
        }
      },
      async clearCache() {
        await api.clearCache([state.currentSong?.videoId].filter(Boolean));
        const files = await api.getCacheFiles();
        publish({ cacheInfo: `${files.length} cached files` });
      },
      async removeHistorySong(key) {
        const previous = state.history;
        const history = previous.filter(song => trackKey(song) !== key);
        if (history.length === previous.length) return false;
        publish({ history });
        if (await persist({ history })) return true;
        if (state.history === history) publish({ history: previous });
        return false;
      },
      clearHistory() {
        const cleared = { history: [], playCounts: {} };
        publish({ dialog: { kind: 'clear-history', async confirm() {
          if (await persist(cleared)) publish(cleared);
        } } });
      },
    };
  }

  return { createSettingsActions };
}));
