(function expose(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SeynSearch = api;
}(typeof window !== 'undefined' ? window : globalThis, () => {
  function create({ state, metadata, publishState }) {
    let sequence = 0;
    async function search() {
      const query = state.query.trim();
      if (!query) return;
      const source = state.searchCategory === 'videos' ? 'youtube' : 'youtube-music';
      const token = ++sequence;
      metadata.cancelKind('search');
      publishState({ searchStatus: 'loading', searchResults: [] });
      try {
        const result = await metadata.search(query, source, 'search');
        if (sequence !== token) return;
        publishState({ searchResults: result.value || [], searchStatus: 'ready' });
      } catch {
        if (sequence !== token) return;
        publishState({ searchStatus: 'error' });
      }
    }
    function setSearchCategory(category) {
      publishState({ searchCategory: category });
      if (state.query.trim()) search();
    }
    function resetSearch(query) {
      ++sequence;
      metadata.cancelKind('search');
      publishState({ searchResults: [], searchStatus: 'idle', query });
    }
    return { search, setSearchCategory, resetSearch };
  }
  return { create };
}));
