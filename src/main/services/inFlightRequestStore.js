function createInFlightRequestStore({ onMetric = () => {} } = {}) {
  const entries = new Map();
  const consumers = new Map();

  function release(entry, consumerId) {
    entry.consumers.delete(consumerId);
    if (consumers.get(consumerId) === entry) consumers.delete(consumerId);
  }

  function acquire(key, consumerId, start) {
    let entry = entries.get(key);
    if (!entry || entry.settled || entry.aborted) {
      entry = {
        key,
        consumers: new Set(),
        settled: false,
        aborted: false,
        abort: null,
        promise: null,
      };
      entries.set(key, entry);
      let started;
      try {
        started = start({ setAbort: (abort) => { entry.abort = abort; } });
      } catch (error) {
        started = Promise.reject(error);
      }
      entry.promise = Promise.resolve(started).finally(() => {
        entry.settled = true;
        if (entries.get(key) === entry) entries.delete(key);
      });
      onMetric({ key, phase: 'started' });
    } else {
      onMetric({ key, phase: 'shared-inflight' });
    }

    entry.consumers.add(consumerId);
    consumers.set(consumerId, entry);
    return entry.promise.finally(() => release(entry, consumerId));
  }

  function cancel(consumerId) {
    const entry = consumers.get(consumerId);
    if (!entry) return false;
    release(entry, consumerId);
    if (entry.consumers.size === 0 && !entry.settled && !entry.aborted) {
      entry.aborted = true;
      entry.abort?.();
      onMetric({ key: entry.key, phase: 'aborted' });
    }
    return true;
  }

  function status(key) {
    const entry = entries.get(key);
    return entry ? { settled: entry.settled, aborted: entry.aborted, consumers: entry.consumers.size } : null;
  }

  return { acquire, cancel, status };
}

module.exports = { createInFlightRequestStore };
