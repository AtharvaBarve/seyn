(function exposePlaybackPolicy(root, factory) {
  const policy = factory();
  if (typeof module === 'object' && module.exports) module.exports = policy;
  if (root) root.SeynPlaybackPolicy = policy;
}(typeof window !== 'undefined' ? window : globalThis, () => {
  function classifyPlaybackError(error, context = {}) {
    const message = String(error?.message || error || '').toLowerCase();
    const code = String(error?.code || '').toLowerCase();
    if (code === 'cancelled' || /cancelled|aborted/.test(message)) return 'cancelled';
    if (code === 'timeout' || /timed out|timeout/.test(message)) return 'playback timed out';
    if (code === 'format-unavailable' || code === 'unsupported-source' || /format|unsupported/.test(message)) return 'unsupported media format';
    if (code === 'provider-cooldown' || code === 'all-providers-failed' || code === 'unavailable' || /provider.*(unavailable|cooldown)/.test(message)) return 'provider temporarily unavailable';
    if (code === 'network' || /network|econn|enotfound|offline|http 5\d\d/.test(message)) return 'network unavailable';
    if (code === 'source-expired' || (context.sourceType === 'direct-stream' && (context.mediaError || /403|404|expired|source/.test(message)))) return 'playback source expired';
    if (context.mediaError) return 'media playback failed';
    return 'track unavailable';
  }

  function shouldRetrySource({ requestToken, currentToken, sourceType, attempts, maxAttempts = 1 }) {
    return requestToken === currentToken && sourceType === 'direct-stream' && attempts < maxAttempts;
  }

  return { classifyPlaybackError, shouldRetrySource };
}));
