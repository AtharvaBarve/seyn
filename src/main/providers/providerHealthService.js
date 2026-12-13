function createProviderHealthService({
  cooldownMs = 60_000,
  maxCooldownMs = 10 * 60_000,
  failureThreshold = 3,
  now = () => Date.now(),
  onTransition = () => {},
} = {}) {
  const states = new Map();

  function stateFor(providerId) {
    if (!states.has(providerId)) {
      states.set(providerId, {
        failures: 0,
        consecutiveFailures: 0,
        unavailableUntil: 0,
        lastError: null,
      });
    }
    return states.get(providerId);
  }

  function canAttempt(providerId) {
    return stateFor(providerId).unavailableUntil <= now();
  }

  function recordSuccess(providerId) {
    const previous = stateFor(providerId);
    const next = { failures: 0, consecutiveFailures: 0, unavailableUntil: 0, lastError: null };
    states.set(providerId, next);
    onTransition({ providerId, type: 'success', previous, next: { ...next } });
    return { ...next };
  }

  function recordFailure(providerId, error, { scope = 'provider' } = {}) {
    const state = stateFor(providerId);
    state.failures += 1;
    state.consecutiveFailures += 1;
    state.lastError = error;
    // Cancellations and known track-specific failures must never affect
    // provider availability or the provider's consecutive failure streak.
    if (error?.retryable === false || error?.code === 'cancelled') {
      state.unavailableUntil = 0;
      state.consecutiveFailures = 0;
      onTransition({ providerId, type: 'ignored-failure', scope, error, next: { ...state } });
      return { ...state };
    }
    // A single request timeout is not evidence that the provider is down.
    // Repeated request-scoped failures are promoted to a bounded outage state.
    const providerFailure = scope === 'provider' || state.consecutiveFailures >= failureThreshold;
    if (providerFailure) {
      const backoff = Math.min(maxCooldownMs, cooldownMs * (2 ** (state.failures - 1)));
      state.unavailableUntil = now() + backoff;
    } else {
      state.unavailableUntil = 0;
    }
    onTransition({
      providerId,
      type: providerFailure ? 'cooldown' : 'request-failure',
      scope,
      error,
      next: { ...state },
    });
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
