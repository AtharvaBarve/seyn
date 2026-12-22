(function exposeMetadata(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SeynMetadata = api;
}(typeof window !== 'undefined' ? window : globalThis, () => {
  function createMetadataController({ api, onMetric = () => {} } = {}) {
    let sequence = 0;
    const active = new Map();
    const requestId = (kind) => `${kind}-${Date.now()}-${++sequence}`;
    const cancel = (id) => {
      if (!id) return false;
      active.delete(id);
      return Boolean(api?.cancelRequest?.(id));
    };
    async function request(kind, execute) {
      const id = requestId(kind);
      active.set(id, kind);
      const started = performance.now();
      try {
        const result = await execute(id);
        if (result?.ok === false) {
          throw Object.assign(new Error('Metadata request failed'), { code: result.code });
        }
        const value = result?.ok === true ? result.value : result;
        onMetric({ requestId: id, operation: `metadata-${kind}`, phase: 'completed', durationMs: performance.now() - started });
        return { id, value };
      } catch (error) {
        onMetric({ requestId: id, operation: `metadata-${kind}`, phase: error?.code === 'cancelled' ? 'cancelled' : 'error', durationMs: performance.now() - started });
        throw error;
      } finally {
        active.delete(id);
      }
    }
    return {
      requestId,
      cancel,
      cancelAll() { [...active.keys()].forEach(cancel); },
      cancelKind(kind) { [...active.entries()].filter(([, activeKind]) => activeKind === kind).forEach(([id]) => cancel(id)); },
      search(query, source, category = 'search') { return request(category, (id) => api.searchYouTube(query, source, id, category, true)); },
      radio(videoId) { return request('recommendations', (id) => api.getTrackRadio(videoId, id)); },
      lyrics(videoId, source) { return request('lyrics', (id) => api.getLyrics(videoId, source, id, true)); },
    };
  }
  return { createMetadataController };
}));
