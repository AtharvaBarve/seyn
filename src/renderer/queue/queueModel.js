(function exposeQueueModel(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SeynQueueModel = api;
}(typeof window !== 'undefined' ? window : globalThis, () => {
  let sequence = 0;
  const entryId = (track) => String(track?.id || track?.videoId || track?.path || track?.title || 'track');
  function createEntry(track, id = null) {
    return { entryId: id || `queue-${Date.now()}-${++sequence}`, track: { ...track } };
  }
  function createQueueModel(initial = []) {
    const model = {
      items: [],
      currentEntryId: null,
      shuffle: false,
      repeat: 'off',
    };
    const indexOf = (id) => model.items.findIndex((item) => item.entryId === id);
    // Keep the original list for shuffle-off. The active order doubles as
    // history before the cursor and a stable playback plan after it.
    let shuffled = [];
    const order = () => model.shuffle ? shuffled : model.items;
    const currentIndex = () => order().findIndex(item => item.entryId === model.currentEntryId);
    model.upcoming = () => order().slice(currentIndex() + 1);
    const resetShuffle = () => {
      shuffled = model.shuffle ? model.items.slice() : [];
      const start = indexOf(model.currentEntryId) + 1;
      for (let i = shuffled.length - 1; i > start; i--) {
        const j = start + Math.floor(Math.random() * (i - start + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
    };
    const ensureCurrent = (track) => {
      if (!track) return null;
      const existing = model.items.find((item) => entryId(item.track) === entryId(track));
      return existing || model.playNext(track);
    };
    model.replace = (tracks, currentTrack = null) => {
      model.items = (tracks || []).map((track) => createEntry(track));
      model.currentEntryId = null;
      if (currentTrack) model.currentEntryId = ensureCurrent(currentTrack).entryId;
      resetShuffle();
      return model;
    };
    model.setCurrent = (entryOrTrack) => {
      const id = typeof entryOrTrack === 'string' ? entryOrTrack : entryOrTrack?.entryId;
      const entry = id != null ? model.items[indexOf(id)] : ensureCurrent(entryOrTrack);
      if (!entry) return null;
      if (model.shuffle) {
        const cursor = currentIndex();
        const target = shuffled.indexOf(entry);
        // A direct pick should not mark the intervening songs as played.
        const wrapBack = model.repeat === 'all' && cursor === 0 && target === shuffled.length - 1;
        if (!wrapBack && target > cursor + 1) {
          shuffled.splice(target, 1);
          shuffled.splice(cursor + 1, 0, entry);
        }
      }
      model.currentEntryId = entry.entryId;
      return entry;
    };
    model.current = () => model.items.find((item) => item.entryId === model.currentEntryId) || null;
    model.add = (track) => {
      const entry = createEntry(track);
      model.items.push(entry);
      if (model.shuffle) shuffled.push(entry);
      if (!model.currentEntryId) model.setCurrent(entry);
      return entry;
    };
    model.playNext = (track) => {
      const entry = createEntry(track);
      if (model.shuffle) shuffled.splice(currentIndex() + 1, 0, entry);
      model.items.splice(indexOf(model.currentEntryId) + 1, 0, entry);
      return entry;
    };
    model.remove = (entryIdToRemove) => {
      const index = indexOf(entryIdToRemove);
      if (index < 0) return null;
      if (entryIdToRemove === model.currentEntryId) return null;
      const [removed] = model.items.splice(index, 1);
      if (model.shuffle) shuffled.splice(shuffled.indexOf(removed), 1);
      return removed;
    };
    model.clearUpcoming = () => {
      const pending = new Set(model.upcoming());
      model.items = model.items.filter(item => !pending.has(item));
      if (model.shuffle) shuffled.length = currentIndex() + 1;
    };
    model.move = (from, to) => {
      if (![from, to].every(i => Number.isInteger(i) && model.items[i]) || from === to) return false;
      const active = order();
      const source = active.indexOf(model.items[from]);
      const destination = active.indexOf(model.items[to]);
      if (Math.min(source, destination) <= currentIndex()) return false;
      const [entry] = active.splice(source, 1);
      active.splice(destination, 0, entry);
      return true;
    };
    model.setShuffle = (enabled) => {
      if (model.shuffle === Boolean(enabled)) return;
      model.shuffle = Boolean(enabled);
      resetShuffle();
    };
    model.setRepeat = (mode) => { model.repeat = ['off', 'one', 'all'].includes(mode) ? mode : 'off'; };
    model.next = ({ automatic = false } = {}) => {
      const index = currentIndex();
      if (index < 0 || model.items.length === 0) return null;
      if (automatic && model.repeat === 'one') return order()[index];
      return order()[index + 1] || (model.repeat === 'all' ? order()[0] : null);
    };
    model.previous = () => {
      const index = currentIndex();
      return order()[index - 1] || (model.repeat === 'all' ? order().at(-1) || null : null);
    };
    model.replace(initial);
    return model;
  }
  return { createQueueModel, createEntry, entryId };
}));
