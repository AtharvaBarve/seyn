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
    };
  }
  return { createStore };
}));
