(function exposeStore(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SeynStore = api;
}(typeof window !== 'undefined' ? window : globalThis, () => {
  function createStore(initialState = {}) {
    let state = initialState;
    const listeners = new Set();
    return {
      getState() { return state; },
      setState(update) {
        const next = typeof update === 'function' ? update(state) : { ...state, ...update };
        if (next && next !== state) state = next;
        listeners.forEach((listener) => listener(state));
        return state;
      },
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      selectSnapshot(project) {
        const subscribers = new Set();
        let published;
        let cached;
        function getSnapshot() {
          const snapshot = cached?.deref();
          const next = project(state);
          const keys = Object.keys(next);
          if (snapshot && keys.length === Object.keys(snapshot).length &&
              keys.every((key) => Object.hasOwn(snapshot, key) && Object.is(next[key], snapshot[key]))) {
            return snapshot;
          }
          const immutable = Object.freeze(next);
          // An observable snapshot keeps its identity, but an unused projection owns no data.
          cached = new WeakRef(immutable);
          return immutable;
        }
        function publish() {
          const next = getSnapshot();
          if (next === published) return;
          published = next;
          subscribers.forEach((notify) => notify());
        }
        return {
          getSnapshot,
          subscribe(listener) {
            if (!subscribers.size) {
              published = getSnapshot();
              listeners.add(publish);
            }
            const notify = () => listener();
            subscribers.add(notify);
            return () => {
              if (!subscribers.delete(notify) || subscribers.size) return;
              listeners.delete(publish);
              published = undefined;
            };
          },
        };
      },
    };
  }
  return { createStore };
}));
