const { ProviderError } = require('./providerErrors');
const { validateRemotePlaybackUrl } = require('../../shared/validation');

function validatePlaybackSource(source, capabilities = {}) {
  if (!source || source.type !== 'http-stream' || capabilities.directStream !== true) {
    throw new ProviderError('format-unavailable', 'Provider cannot supply a direct playback source', {
      providerId: source?.providerId || '',
      retryable: false,
    });
  }
  const result = validateRemotePlaybackUrl(source.url, source.providerId);
  if (!result.valid) {
    throw new ProviderError('unsupported-source', `Playback source rejected: ${result.reason}`, {
      providerId: source.providerId || '',
      retryable: false,
    });
  }
  return {
    type: 'http-stream',
    url: result.url,
    mimeType: typeof source.mimeType === 'string' ? source.mimeType.slice(0, 256) : '',
    providerId: source.providerId,
  };
}

module.exports = { validatePlaybackSource };
