(function expose(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SeynProgress = api;
}(typeof window !== 'undefined' ? window : globalThis, () => {
  function create({ state, formatTime, durationSeconds }) {
    function setRange(input, value, max) { if (!input) return; const ratio = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0; input.style.setProperty('--progress', `${ratio}%`); }
    const progressListeners = new Set();
    function connectProgress(range, elapsed, duration) {
      function update(position, max) {
        const upperBound = String(Math.max(1, max));
        if (range.max !== upperBound) range.max = upperBound;
        range.value = position;
        setRange(range, position, max);
        const elapsedText = formatTime(position);
        const durationText = formatTime(max);
        if (elapsed.textContent !== elapsedText) elapsed.textContent = elapsedText;
        if (duration.textContent !== durationText) duration.textContent = durationText;
      }
      update(state.position, state.duration || durationSeconds(state.currentSong));
      progressListeners.add(update);
      return () => progressListeners.delete(update);
    }
    function updatePlaybackProgress() {
      const duration = state.duration || durationSeconds(state.currentSong);
      progressListeners.forEach((update) => update(state.position, duration));
    }
    return { connectProgress, updatePlaybackProgress, get subscriptionCount() { return progressListeners.size; } };
  }
  return { create };
}));
