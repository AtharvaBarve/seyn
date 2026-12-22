(function exposeLibrary(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SeynLibrary = api;
}(typeof window !== 'undefined' ? window : globalThis, () => {
  function create({ api, publishState }) {
    let generation = 0;
    let folderGeneration = 0;

    async function load() {
      const request = ++generation;
      publishState({ libraryStatus: 'loading' });
      try {
        const songs = await api.getLocalSongs();
        if (!Array.isArray(songs)) throw new Error('Invalid library response');
        if (request === generation) publishState({ songs, libraryStatus: 'ready' });
      } catch (error) {
        if (request !== generation) return;
        console.warn('[library] could not load songs', error);
        publishState({ libraryStatus: 'error' });
      }
    }

    async function browseFolder() {
      try {
        const songs = await api.browseMusicFolder();
        if (songs == null) return;
        ++generation;
        const request = ++folderGeneration;
        publishState({ songs, libraryStatus: 'ready' });
        const { musicFolder } = await api.getSettings();
        if (request === folderGeneration) publishState({ musicFolder });
      } catch (error) {
        console.warn('[library] could not change music folder', error);
        publishState({ storageError: 'Couldn’t open the selected music folder. Check access to the folder and try again.' });
      }
    }

    return { load, browseFolder };
  }

  return { create };
}));
