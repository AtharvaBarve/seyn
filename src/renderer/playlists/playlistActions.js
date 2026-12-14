(function exposePlaylistActions(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SeynPlaylists = api;
}(typeof window !== 'undefined' ? window : globalThis, () => {
  const artworkFields = [
    'thumbnailLarge', 'artwork', 'highResThumbnail', 'thumbnailVariants',
    'thumbnailMedium', 'thumbnail', 'art',
  ];

  function createPlaylistActions({ getState, publish, persist, trackKey }) {
    function savePlaylists(playlists, patch = {}) {
      publish({ playlists, ...patch });
      persist({ playlists });
    }

    function updateTracks(id, update) {
      const { playlists } = getState();
      const playlist = playlists.find((item) => item.id === id);
      if (!playlist) return false;
      const songs = update(playlist.songs || []);
      if (!songs) return false;
      savePlaylists(playlists.map((item) => item === playlist ? { ...item, songs } : item));
      return true;
    }

    return {
      select(id) {
        publish({ selectedPlaylistId: id });
      },
      create(name, song) {
        name = name.trim();
        if (!name) return false;
        const { playlists } = getState();
        let timestamp = Date.now();
        while (playlists.some((item) => item.id === `playlist-${timestamp}`)) timestamp++;
        savePlaylists([...playlists, { id: `playlist-${timestamp}`, name, songs: song ? [{ ...song }] : [] }]);
        return true;
      },
      add(id, song) {
        return updateTracks(id, (songs) => songs.some((item) => trackKey(item) === trackKey(song))
          ? null : [...songs, { ...song }]);
      },
      remove(id) {
        const { playlists, selectedPlaylistId } = getState();
        const next = playlists.filter((item) => item.id !== id);
        if (next.length === playlists.length) return false;
        savePlaylists(next, { selectedPlaylistId: selectedPlaylistId === id ? null : selectedPlaylistId });
        return true;
      },
      editTracks(id, index, offset, expectedTrack) {
        return updateTracks(id, (songs) => {
          if (!songs[index] || !songs[index + offset] || (expectedTrack && songs[index] !== expectedTrack)) return null;
          const next = songs.slice();
          const [song] = next.splice(index, 1);
          if (offset) next.splice(index + offset, 0, song);
          return next;
        });
      },
      updateArtwork(song) {
        const { playlists } = getState();
        const key = trackKey(song);
        const artwork = Object.fromEntries(artworkFields.filter((name) => {
          const value = song[name];
          return Array.isArray(value) ? value.length > 0 : typeof value === 'string' && value.trim();
        }).map((name) => [name, song[name]]));
        const fields = Object.keys(artwork);
        if (!fields.length) return;
        let changed = false;
        const next = playlists.map((playlist) => {
          let changedTracks = false;
          const songs = (playlist.songs || []).map((item) => {
            if (trackKey(item) !== key ||
                fields.every((name) => Object.is(artwork[name], item[name]) ||
                  (Array.isArray(artwork[name]) && JSON.stringify(artwork[name]) === JSON.stringify(item[name])))) return item;
            changedTracks = true;
            return { ...item, ...artwork };
          });
          if (!changedTracks) return playlist;
          changed = true;
          return { ...playlist, songs };
        });
        if (changed) savePlaylists(next);
      },
    };
  }

  return { createPlaylistActions };
}));
