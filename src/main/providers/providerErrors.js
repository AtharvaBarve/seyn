class ProviderError extends Error {
  constructor(code, message, options = {}) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.providerId = options.providerId || '';
    this.retryable = options.retryable !== false;
    this.cause = options.cause;
  }
}

function isCancellationError(error) {
  return error?.code === 'cancelled'
    || error?.name === 'AbortError'
    || /cancelled|aborted/i.test(String(error?.message || ''));
}

function classifyProviderError(error, providerId = '') {
  if (error instanceof ProviderError) return error;
  const message = String(error?.message || error || 'Unknown provider error');
  const normalized = message.toLowerCase();

  let code = 'unknown';
  if (isCancellationError(error)) code = 'cancelled';
  else if (/timed out|timeout|etimedout/.test(normalized)) code = 'timeout';
  else if (/requested format is not available|format .*not available|no suitable formats/.test(normalized)) code = 'format-unavailable';
  else if (/decipher|signature|transform function|n transform|player response/.test(normalized)) code = 'decipher-failure';
  else if (/not found|enoent|not available|executable/.test(normalized)) code = 'unavailable';
  else if (/network|econn|enotfound|403|429|5\d\d|socket|http/.test(normalized)) code = 'network';

  return new ProviderError(code, message, {
    providerId,
    retryable: code !== 'cancelled' && code !== 'format-unavailable',
    cause: error,
  });
}

module.exports = { ProviderError, classifyProviderError, isCancellationError };
