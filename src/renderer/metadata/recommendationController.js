(function expose(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.SeynRecommendationController = api;
}(typeof window !== "undefined" ? window : globalThis, () => {
  function create({ state, metadata, publishState, trackKey, dedupe, pickSeeds, rankRadioTracks }) {
    let recommendationRequest = null;
    let completedRecommendationKey = null;
    async function refreshRecommendations() {
      const seeds = pickSeeds(state, trackKey);
      const key = seeds.map(song => song.videoId).sort().join('|');
      if (recommendationRequest?.key === key) return;
      if (recommendationRequest) metadata.cancelKind('recommendations');
      if (completedRecommendationKey === key) {
        recommendationRequest = null;
        return;
      }

      const request = { key };
      recommendationRequest = request;
      const kind = seeds.length ? 'personalized' : 'discovery';
      if (state.recommendationKind !== kind) {
        completedRecommendationKey = null;
        publishState({ recommendations: [], recommendationKind: null });
      }
      const tasks = seeds.length
        ? seeds.map(seed => metadata.radio(seed.videoId))
        : ['indie music discoveries', 'popular songs'].map(query => metadata.search(query, 'youtube-music', 'recommendations'));
      const responses = await Promise.allSettled(tasks);
      if (recommendationRequest !== request) return;
      recommendationRequest = null;
      const batches = responses.flatMap(result =>
        result.status === 'fulfilled' && Array.isArray(result.value.value) ? [result.value.value] : []);
      const recommendations = seeds.length
        ? rankRadioTracks(batches, seeds, [...state.history, ...state.likedSongs])
        : dedupe(batches.flat()).slice(0, 10);
      completedRecommendationKey = recommendations.length && responses.every(result => result.status === 'fulfilled') ? key : null;
      publishState({ recommendations, recommendationKind: kind });
    }
    return { refreshRecommendations };
  }
  return { create };
}));
