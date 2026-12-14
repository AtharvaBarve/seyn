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
        let snapshot;
        function getSnapshot() {
          const next = project(state);
          const keys = Object.keys(next);
          if (!snapshot || keys.length !== Object.keys(snapshot).length ||
              !keys.every((key) => Object.hasOwn(snapshot, key) && Object.is(next[key], snapshot[key]))) {
            snapshot = Object.freeze(next);
          }
          return snapshot;
        }
        return {
          getSnapshot,
          subscribe(listener) {
            let previous = getSnapshot();
            const publish = () => {
              const next = getSnapshot();
              if (next === previous) return;
              previous = next;
              listener();
            };
            listeners.add(publish);
            return () => listeners.delete(publish);
          },
        };
      },
    };
  }
  return { createStore };
}));
