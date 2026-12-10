const { ProviderError, classifyProviderError, isCancellationError } = require('./providerErrors');

function redactErrorMessage(message) {
  return String(message || '').replace(/https?:\/\/[^\s)]+/gi, '[redacted-url]');
}

function withTimeout(task, timeoutMs, onTimeout) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return task;
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      onTimeout?.();
      reject(new ProviderError('timeout', `Provider timed out after ${timeoutMs} ms`));
    }, timeoutMs);
  });
  return Promise.race([task, timeout]).finally(() => clearTimeout(timer));
}

function createProviderRegistry({ providers, health, timeoutMs = 20_000, logger = console, onMetric = () => {} }) {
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

      let available = false;
      try {
        available = await provider.isAvailable(request);
      } catch (error) {
        const classified = classifyProviderError(error, provider.id);
        health.recordFailure(provider.id, classified);
        failures.push(classified);
        onMetric({
          requestId: request.requestId,
          operation: 'provider',
          providerId: provider.id,
          phase: 'availability-error',
          errorCode: classified.code,
        });
        continue;
      }

      if (!available) {
        onMetric({
          requestId: request.requestId,
          operation: 'provider',
          providerId: provider.id,
          phase: 'unavailable',
        });
        continue;
      }

      onMetric({
        requestId: request.requestId,
        operation: 'provider',
        providerId: provider.id,
        phase: 'attempt',
      });

      try {
        const result = await withTimeout(
          provider[methodName](request),
          provider.timeoutMs || timeoutMs,
          () => request.abort?.(),
        );
        health.recordSuccess(provider.id);
        onMetric({
          requestId: request.requestId,
          operation: 'provider',
          providerId: provider.id,
          phase: 'success',
        });
        return result;
      } catch (error) {
        const classified = classifyProviderError(error, provider.id);
        if (isCancellationError(classified)) throw classified;
        health.recordFailure(provider.id, classified);
        failures.push(classified);
        onMetric({
          requestId: request.requestId,
          operation: 'provider',
          providerId: provider.id,
          phase: 'failure',
          errorCode: classified.code,
        });
        logger.warn?.(`[provider:${provider.id}] ${classified.code}: ${redactErrorMessage(classified.message)}`);
      }
    }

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
