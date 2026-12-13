(function exposePlayback(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SeynPlayback = api;
}(typeof window !== 'undefined' ? window : globalThis, () => {
  function createPlaybackController({ audio, api, state, setState, queue, emitMetric, onTrackReady, onError, performanceNow = () => performance.now() }) {
    let token = 0;
    let activeRequestId = null;
    let cleanupMetrics = null;
    let cleanupSource = null;
    let resume = null;
    let command = 0;
    let preparationActive = false;
    const validateSource = (source) => {
      if (!source || source.type !== 'http-stream' || source.providerId !== 'ytdl') return { valid: false, reason: 'unsupported-source' };
      try {
        const url = new URL(source.url);
        const host = url.hostname.toLowerCase().replace(/\.$/, '');
        if (url.protocol !== 'https:') return { valid: false, reason: 'insecure-url' };
        if (!(host === 'googlevideo.com' || host.endsWith('.googlevideo.com'))) return { valid: false, reason: 'origin-not-allowed' };
        return { valid: true };
      } catch { return { valid: false, reason: 'invalid-url' }; }
    };
    const toUrl = (value) => {
      if (!value) return '';
      if (/^(https?:|file:)/i.test(value)) return value;
      const drive = /^[a-z]:[\\/]/i.test(value);
      const unc = value.startsWith('\\\\');
      const path = drive || unc ? value.replaceAll('\\', '/') : value;
      const encoded = encodeURI(path).replaceAll('#', '%23').replaceAll('?', '%3F');
      if (unc) return 'file:' + encoded;
      return (drive ? 'file:///' : 'file://') + encoded;
    };
    const requestId = () => `playback-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    function metrics(id, source) {
      cleanupMetrics?.();
      const listeners = [];
      const selectedAt = performanceNow();
      const once = (event, phase) => {
        const fn = () => emitMetric({ requestId: id, operation: 'playback-startup', phase, source, durationMs: performanceNow() - selectedAt });
        audio.addEventListener(event, fn, { once: true }); listeners.push([event, fn]);
      };
      once('loadedmetadata', 'audio-ready'); once('canplay', 'can-play'); once('playing', 'playing');
      let waitingAt = null;
      const waiting = () => { waitingAt ??= performanceNow(); emitMetric({ requestId: id, operation: 'buffering', phase: 'waiting', source, positionSeconds: audio.currentTime || 0 }); };
      const playing = () => { if (waitingAt === null) return; emitMetric({ requestId: id, operation: 'buffering', phase: 'recovered', source, durationMs: performanceNow() - waitingAt }); waitingAt = null; };
      audio.addEventListener('waiting', waiting); audio.addEventListener('playing', playing); listeners.push(['waiting', waiting], ['playing', playing]);
      cleanupMetrics = () => { listeners.forEach(([event, fn]) => audio.removeEventListener(event, fn)); cleanupMetrics = null; };
    }
    function releaseSource() {
      command++;
      cleanupSource?.();
      cleanupSource = resume = null;
    }
    function cancel() {
      token++;
      releaseSource();
      cleanupMetrics?.();
      audio.pause();
      if (activeRequestId) api.cancelRequest?.(activeRequestId);
      activeRequestId = null;
      preparationActive = false;
      setState(s => ({ ...s, playing: false, playbackStatus: 'paused', activePlaybackRequestId: null }));
    }
    function setTrackState(song, status = 'preparing') {
      setState((current) => ({ ...current, currentSong: song, playbackStatus: status, playbackError: null, playing: status === 'playing', position: 0, duration: 0, activePlaybackRequestId: activeRequestId }));
    }
    async function play(song, { playbackList = null, position = 0 } = {}) {
      if (!song) return false;
      const currentToken = ++token;
      const deadlineAt = Date.now() + 25_000;
      if (activeRequestId) api.cancelRequest?.(activeRequestId);
      activeRequestId = requestId(); preparationActive = song.source !== 'local';
      if (playbackList?.length) queue.replace(playbackList, song); else queue.setCurrent(queue.current() || song);
      const entry = queue.current() || queue.ensureCurrent?.(song);
      if (entry) queue.setCurrent(entry.entryId);
      const sourceClass = song.source === 'local' ? 'local' : 'online';
      emitMetric({ requestId: activeRequestId, operation: 'playback-selection', phase: 'selected', source: sourceClass });
      releaseSource();
      cleanupMetrics?.(); audio.pause(); audio.removeAttribute('src'); audio.load();
      setTrackState(song);
      metrics(activeRequestId, sourceClass);
      const id = activeRequestId;
      const fail = (error, context = {}) => {
        if (currentToken !== token) return;
        preparationActive = false;
        releaseSource();
        cleanupMetrics?.();
        const category = globalThis.SeynPlaybackPolicy?.classifyPlaybackError?.(error, context) || 'track unavailable';
        setState((current) => ({ ...current, playbackStatus: 'error', playing: false, playbackError: category }));
        emitMetric({ requestId: id, operation: 'playback-error', phase: category, errorCode: String(error?.code || category).slice(0, 64) });
        onError?.(category);
      };
      let retried = false;
      let notified = false;
      const assign = async (filePath, playbackSource, resumePosition = 0) => {
        if (currentToken !== token || !filePath) return false;
        releaseSource();
        const restore = () => seek(resumePosition);
        const cleanup = () => {
          audio.removeEventListener('error', handleMediaError);
          audio.removeEventListener('loadedmetadata', restore);
        };
        const recover = async (error) => {
          if (currentToken !== token || cleanupSource !== cleanup) return false;
          releaseSource();
          if (playbackSource === 'direct-stream' && !retried) {
            retried = true;
            preparationActive = true;
            const offset = audio.currentTime || resumePosition;
            setState(s => ({ ...s, playing: false, playbackStatus: 'preparing' }));
            const retry = await api.resolvePlaybackSource({
              ...song, requestId: id, deadlineAt: notified ? Date.now() + 25_000 : deadlineAt,
            }).catch(() => null);
            if (currentToken !== token) return false;
            if (validateSource(retry).valid) return assign(retry.url, playbackSource, offset);
          }
          fail(error, { sourceType: playbackSource, mediaError: true });
          return false;
        };
        const handleMediaError = () => void recover(new Error('Audio source became unavailable'));
        cleanupSource = cleanup;
        audio.src = filePath;
        audio.volume = state.muted ? 0 : state.volume;
        audio.addEventListener('error', handleMediaError, { once: true });
        if (resumePosition > 0) audio.addEventListener('loadedmetadata', restore, { once: true });
        resume = async () => {
          const attempt = ++command;
          try {
            await audio.play();
          } catch (error) {
            return attempt === command ? recover(error) : false;
          }
          if (attempt !== command) return false;
          preparationActive = false;
          setState(s => ({ ...s, playbackStatus: 'playing', playing: true, activePlaybackRequestId: id }));
          if (!notified) {
            notified = true;
            onTrackReady?.(song, id);
          }
          return true;
        };
        return resume();
      };
      try {
        if (song.source === 'local') return assign(toUrl(song.path), 'local', position);
        const resolved = await api.resolvePlaybackSource({ ...song, requestId: id, deadlineAt });
        if (currentToken !== token) return false;
        if (resolved?.type === 'cache-file' && resolved.path) return assign(toUrl(resolved.path), 'cache', position);
        const valid = validateSource(resolved);
        if (valid.valid) return assign(resolved.url, 'direct-stream', position);
        const filePath = await api.downloadAudio({ ...song, requestId: id, deadlineAt });
        if (filePath) return assign(toUrl(filePath), 'completed-file', position);
        throw Object.assign(new Error('No playable media was returned'), { code: 'track-unavailable' });
      } catch (error) { fail(error); return false; }
    }
    function toggle() {
      if (!resume) return;
      if (audio.paused) return resume();
      command++;
      audio.pause();
      preparationActive = false;
      setState(s => ({ ...s, playing: false, playbackStatus: 'paused' }));
    }
    function seek(seconds) {
      if (!Number.isFinite(seconds)) return;
      const duration = Number.isFinite(audio.duration) && audio.duration >= 0 ? audio.duration : Infinity;
      try { audio.currentTime = Math.max(0, Math.min(duration, seconds)); } catch { /* media metadata may not be ready */ }
    }
    function volume(value) { const next = Math.max(0, Math.min(1, Number(value) || 0)); audio.volume = next; setState((s) => ({ ...s, volume: next, muted: next === 0 })); }
    return { play, cancel, toggle, seek, volume, get audio() { return audio; }, get activeRequestId() { return activeRequestId; }, get preparationActive() { return preparationActive; } };
  }
  return { createPlaybackController };
}));
