const { ProviderError, classifyProviderError, isCancellationError } = require('./providerErrors');

function redactErrorMessage(message) {
  return String(message || '').replace(/https?:\/\/[^\s)]+/gi, '[redacted-url]');
}

function withTimeout(task, timeoutMs, onTimeout) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return task;
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new ProviderError('timeout', `Provider timed out after ${timeoutMs} ms`));
      onTimeout?.();
    }, timeoutMs);
  });
  return Promise.race([task, timeout]).finally(() => clearTimeout(timer));
}

function failureScope(error) {
  if (error?.code === 'cancelled' || error?.code === 'format-unavailable') return 'track';
  if (error?.code === 'timeout') return 'request';
  return 'provider';
}

function createProviderRegistry({ providers, health, timeoutMs = 20_000, logger = console, onMetric = () => {} }) {
  function recordFailure(providerId, error) {
    const scope = failureScope(error);
    const status = health.recordFailure(providerId, error, { scope });
    onMetric({
      requestId: error?.requestId,
      operation: 'provider-health',
      providerId,
      phase: status.unavailableUntil > Date.now() ? 'cooldown' : 'request-failure',
      scope,
      failureCount: status.failures,
      consecutiveFailures: status.consecutiveFailures,
      cooldownMs: Math.max(0, status.unavailableUntil - Date.now()),
      errorCode: error?.code || 'unknown',
    });
    return status;
  }

  async function run(request, methodName) {
    const failures = [];
    const candidateProviders = request.providers || providers;

    for (const provider of candidateProviders) {
      if (!health.canAttempt(provider.id)) {
        onMetric({
          requestId: request.requestId,
          operation: 'provider',
          providerId: provider.id,
          phase: 'cooldown-skip',
        });
        continue;
      }

      if (request.signal?.aborted) throw new ProviderError('cancelled', 'Playback cancelled');
      const remaining = Number.isFinite(request.deadlineAt) ? request.deadlineAt - Date.now() : Infinity;
      if (remaining <= 0) {
        failures.push(new ProviderError('timeout', 'Playback deadline exceeded', { providerId: provider.id }));
        break;
      }

      const controller = new AbortController();
      const abort = () => controller.abort();
      const attempt = { ...request, signal: controller.signal, abort };
      const budget = Math.min(provider.timeoutMs || timeoutMs, remaining);
      const expires = Math.min(Date.now() + budget, request.deadlineAt ?? Infinity);
      let checking = true;
      let cancel;
      const cancelled = new Promise((_, reject) => {
        cancel = () => {
          reject(new ProviderError('cancelled', 'Playback cancelled', { providerId: provider.id }));
          abort();
        };
      });
      request.signal?.addEventListener('abort', cancel, { once: true });
      const metric = phase => onMetric({
        requestId: request.requestId, operation: 'provider', providerId: provider.id, phase,
      });
      async function execute() {
        const available = await provider.isAvailable(attempt);
        if (attempt.signal.aborted) throw new ProviderError('cancelled', 'Playback cancelled');
        if (Date.now() >= expires) {
          abort();
          throw new ProviderError('timeout', 'Provider availability deadline exceeded');
        }
        if (!available) return null;
        checking = false;
        metric('attempt');
        return { result: await provider[methodName](attempt) };
      }
      try {
        const outcome = await withTimeout(Promise.race([execute(), cancelled]), budget, abort);
        if (request.signal?.aborted) throw new ProviderError('cancelled', 'Playback cancelled');
        if (!outcome) {
          metric('unavailable');
          continue;
        }
        const { result } = outcome;
        health.recordSuccess(provider.id);
        metric('success');
        return result;
      } catch (error) {
        const classified = classifyProviderError(error, provider.id);
        if (isCancellationError(classified)) throw classified;
        recordFailure(provider.id, classified);
        failures.push(classified);
        onMetric({
          requestId: request.requestId,
          operation: 'provider',
          providerId: provider.id,
          phase: checking ? 'availability-error' : 'failure',
          errorCode: classified.code,
        });
        logger.warn?.(`[provider:${provider.id}] ${classified.code}: ${redactErrorMessage(classified.message)}`);
        if (classified.code === 'timeout' && controller.signal.aborted && budget === remaining) break;
      } finally {
        request.signal?.removeEventListener('abort', cancel);
      }
    }

    // Legacy callback-only callers receive cancellation only once fallback is exhausted.
    if (!request.signal && failures.some(error => error.code === 'timeout')) request.abort?.();
    for (const provider of candidateProviders) {
      if (!health.canAttempt(provider.id)) {
        const status = health.getStatus(provider.id);
        failures.push(new ProviderError(
          'provider-cooldown',
          `${provider.id} is cooling down`,
          { providerId: provider.id, cause: status.lastError },
        ));
      }
    }
    const summary = failures.map((failure) => `${failure.providerId}:${failure.code}`).join(', ');
    throw new ProviderError(
      'all-providers-failed',
      summary ? `All media providers failed (${summary})` : 'No media providers are available',
      { cause: failures },
    );
  }

  async function prepare(request) {
    return run(request, 'prepare');
  }

  async function resolveSource(request) {
    const sourceProviders = providers.filter((provider) => typeof provider.resolveSource === 'function');
    if (sourceProviders.length === 0) {
      throw new ProviderError('format-unavailable', 'No provider supports direct playback');
    }
    return run({ ...request, providers: sourceProviders }, 'resolveSource');
  }

  return { prepare, resolveSource };
}

module.exports = { createProviderRegistry, withTimeout };
