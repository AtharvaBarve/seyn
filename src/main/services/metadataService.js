const { performance } = require('perf_hooks');

class MetadataError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'MetadataError';
    this.code = code;
  }
}

const DEFAULTS = Object.freeze({
  search: { maxEntries: 100, ttlMs: 10 * 60 * 1000, emptyTtlMs: 30 * 1000 },
  lyrics: { maxEntries: 200, ttlMs: 60 * 60 * 1000, emptyTtlMs: 30 * 1000 },
  similar: { maxEntries: 100, ttlMs: 30 * 60 * 1000, emptyTtlMs: 30 * 1000 },
  recommendations: { maxEntries: 10, ttlMs: 10 * 60 * 1000, emptyTtlMs: 30 * 1000 },
});

function normalizeText(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function createMetadataService({
  providers,
  cancelRequest = () => false,
  emitMetric = () => {},
  now = () => Date.now(),
  timeoutMs = 10_000,
  limits = {},
} = {}) {
  const caches = new Map(Object.keys(DEFAULTS).map((category) => [category, new Map()]));
  const inflight = new Map();
  const consumerBindings = new Map();
  let sequence = 0;

  function configFor(category) {
    return { ...DEFAULTS[category] || DEFAULTS.search, ...(limits[category] || {}) };
  }

  function emit(category, phase, requestId, extra = {}) {
    emitMetric({
      requestId,
      operation: 'metadata-cache',
      category,
      phase,
      ...extra,
    });
  }

  function cacheFor(category) {
    if (!caches.has(category)) caches.set(category, new Map());
    return caches.get(category);
  }

  function get(category, key, requestId = '') {
    const cache = cacheFor(category);
    const entry = cache.get(key);
    if (!entry) {
      emit(category, 'miss', requestId);
      return undefined;
    }
    if (entry.expiresAt <= now()) {
      cache.delete(key);
      emit(category, 'expired', requestId);
      return undefined;
    }
    cache.delete(key);
    cache.set(key, entry);
    emit(category, 'hit', requestId);
    return entry.value;
  }

  function set(category, key, value, requestId = '') {
    const cache = cacheFor(category);
    const config = configFor(category);
    const isEmpty = Array.isArray(value) ? value.length === 0 : !value || (typeof value === 'object' && !value.lyrics && !value.lines?.length);
    cache.delete(key);
    cache.set(key, {
      value,
      expiresAt: now() + (isEmpty ? config.emptyTtlMs : config.ttlMs),
    });
    while (cache.size > config.maxEntries) {
      const oldestKey = cache.keys().next().value;
      cache.delete(oldestKey);
      emit(category, 'eviction', requestId);
    }
  }

  function removeConsumer(binding) {
    const bindings = consumerBindings.get(binding.requestId);
    bindings?.delete(binding);
    if (bindings?.size === 0) consumerBindings.delete(binding.requestId);
    binding.entry.consumers.delete(binding);
  }

  function settleEntry(entry, error, value) {
    if (entry.settled) return;
    entry.settled = true;
    clearTimeout(entry.timer);
    if (inflight.get(entry.key) === entry) inflight.delete(entry.key);
    if (!error && !entry.cancelled) set(entry.category, entry.key, value, entry.requestId);
    for (const binding of [...entry.consumers]) {
      removeConsumer(binding);
      if (binding.cancelled) continue;
      if (error) binding.reject(error);
      else binding.resolve(value);
    }
    entry.consumers.clear();
  }

  function startEntry(category, key, requestId, execute) {
    const entry = {
      category,
      key,
      requestId: `metadata-${category}-${Date.now()}-${++sequence}`,
      consumers: new Set(),
      settled: false,
      cancelled: false,
      timer: null,
    };
    inflight.set(key, entry);
    const startedAt = performance.now();
    let providerPromise;
    try {
      providerPromise = Promise.resolve(execute(entry.requestId));
    } catch (error) {
      providerPromise = Promise.reject(error);
    }
    providerPromise.then((value) => {
      if (entry.settled || entry.cancelled) return;
      emitMetric({ requestId: entry.requestId, operation: 'metadata', category, phase: 'completed', durationMs: performance.now() - startedAt });
      settleEntry(entry, null, value);
    }, (error) => {
      if (entry.settled || entry.cancelled) return;
      emitMetric({ requestId: entry.requestId, operation: 'metadata', category, phase: error?.code === 'cancelled' ? 'cancelled' : 'error', durationMs: performance.now() - startedAt, errorCode: error?.code || 'unknown' });
      settleEntry(entry, error);
    });
    // Prevent a late rejection after timeout/cancellation from becoming an
    // unhandled rejection. It cannot repopulate the cache after settlement.
    providerPromise.catch(() => {});
    entry.timer = setTimeout(() => {
      if (entry.settled) return;
      entry.cancelled = true;
      emitMetric({ requestId: entry.requestId, operation: 'metadata', category, phase: 'timeout', durationMs: performance.now() - startedAt });
      cancelRequest(entry.requestId);
      settleEntry(entry, new MetadataError('timeout', `Metadata request timed out after ${timeoutMs} ms`));
    }, timeoutMs);
    return entry;
  }

  function request({ category, key, requestId = '', execute }) {
    const consumerId = requestId || `metadata-consumer-${Date.now()}-${++sequence}`;
    const cached = get(category, key, consumerId);
    if (cached !== undefined) return Promise.resolve(cached);
    let entry = inflight.get(key);
    if (entry) {
      emit(category, 'shared-inflight', consumerId);
    } else {
      entry = startEntry(category, key, requestId, execute);
      emit(category, 'provider-invocation', consumerId);
    }
    return new Promise((resolve, reject) => {
      const binding = { requestId: consumerId, entry, resolve, reject, cancelled: false };
      entry.consumers.add(binding);
      if (!consumerBindings.has(consumerId)) consumerBindings.set(consumerId, new Set());
      consumerBindings.get(consumerId).add(binding);
      if (entry.settled) {
        removeConsumer(binding);
        reject(new MetadataError('unavailable', 'Metadata request completed before consumer registration'));
      }
    });
  }

  function cancel(requestId) {
    const bindings = consumerBindings.get(requestId);
    if (!bindings) return false;
    for (const binding of [...bindings]) {
      binding.cancelled = true;
      removeConsumer(binding);
      binding.reject(new MetadataError('cancelled', 'Metadata request cancelled'));
      const entry = binding.entry;
      if (entry.consumers.size === 0 && !entry.settled) {
        entry.cancelled = true;
        entry.settled = true;
        if (inflight.get(entry.key) === entry) inflight.delete(entry.key);
        clearTimeout(entry.timer);
        emit(entry.category, 'consumer-cancelled', requestId);
        cancelRequest(entry.requestId);
      }
    }
    return true;
  }

  function invalidate(category, key) {
    return cacheFor(category).delete(key);
  }

  function clear(category) {
    if (category) cacheFor(category).clear();
    else caches.forEach((cache) => cache.clear());
  }

  function stats() {
    return Object.fromEntries([...caches].map(([category, cache]) => [category, { entries: cache.size, maxEntries: configFor(category).maxEntries }]));
  }

  return {
    request,
    cancel,
    get,
    set,
    invalidate,
    clear,
    stats,
    normalizeText,
    MetadataError,
  };
}

function searchCacheKey(query, source, category = 'search', limit = 25) {
  return `${category}|${source}|${normalizeText(query)}|limit:${limit}`;
}

function lyricsCacheKey(videoId, source = 'youtube-music', language = '') {
  return `lyrics|${source}|${String(videoId || '')}|${normalizeText(language)}`;
}

module.exports = { DEFAULTS, MetadataError, createMetadataService, lyricsCacheKey, normalizeText, searchCacheKey };
