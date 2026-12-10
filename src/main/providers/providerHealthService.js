function createProviderHealthService({ cooldownMs = 60_000, maxCooldownMs = 10 * 60_000, now = () => Date.now() } = {}) {
  const states = new Map();

  function stateFor(providerId) {
    if (!states.has(providerId)) {
      states.set(providerId, { failures: 0, unavailableUntil: 0, lastError: null });
    }
    return states.get(providerId);
  }

  function canAttempt(providerId) {
    return stateFor(providerId).unavailableUntil <= now();
  }

  function recordSuccess(providerId) {
    states.set(providerId, { failures: 0, unavailableUntil: 0, lastError: null });
  }

  function recordFailure(providerId, error) {
    const state = stateFor(providerId);
    state.failures += 1;
    state.lastError = error;
    // Request-specific failures must not make every later track wait.
    if (error?.retryable === false || error?.code === 'cancelled') {
      state.unavailableUntil = 0;
      return { ...state };
    }
    const backoff = Math.min(maxCooldownMs, cooldownMs * (2 ** (state.failures - 1)));
    state.unavailableUntil = now() + backoff;
    return { ...state };
  }

  function getStatus(providerId) {
    return { ...stateFor(providerId) };
  }

  function reset() {
    states.clear();
  }

  return { canAttempt, getStatus, recordFailure, recordSuccess, reset };
}

module.exports = { createProviderHealthService };
