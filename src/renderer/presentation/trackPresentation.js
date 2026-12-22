(function expose(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SeynPresentation = api;
}(typeof window !== 'undefined' ? window : globalThis, () => {
  function create({ FALLBACK_ART }) {
    const artworkSizes = { compact: 120, card: 440, expanded: 1080 };
    const artworkHosts = /^(?:lh[1-6]|yt3)\.googleusercontent\.com$/i;
    const artworkDimensions = /=w(\d+)-h(\d+)(?=-|$)/;
    const SESSION_GREETING = (() => {
      const hour = new Date().getHours();
      const timeAware = hour < 12 ? ['Good morning.'] : hour < 18 ? ['Good afternoon.'] : ['Good evening.'];
      const general = ['Good to see you again.', "What's on your mind today?", 'What are we listening to today?', 'Find something you love.', 'Back for another listen?', 'Something for your mood.'];
      const options = [...timeAware, ...general];
      return options[Math.floor(Math.random() * options.length)];
    })();

    const icons = {
      home: '<path d="m4 10 8-6 8 6v9a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9Z"/>',
      search: '<circle cx="11" cy="11" r="5.5"/><path d="m16 16 4 4"/>',
      library: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
      playlist: '<path d="M4 6h11M4 11h11M4 16h7"/><path d="M18 14v6m0 0a2 2 0 1 1-2-2m2 2V7l3-1"/>',
      heart: '<path d="M12 20.5S3 15.2 3 9.2C3 6.6 4.9 5 7.1 5c2 0 3.5 1.1 4.9 2.7C13.4 6.1 14.9 5 16.9 5 19.1 5 21 6.6 21 9.2c0 6-9 11.3-9 11.3Z"/>',
      history: '<path d="M4 12a8 8 0 1 0 2.3-5.7L4 8.5"/><path d="M4 4v4.5h4.5M12 8v4l2.8 1.7"/>',
      settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.7 1.7-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-2.4v-.2a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L8 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H6v-2.4h.8a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L8 8.6l1.7-1.7.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.6v-.2h2.4v.2a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1 1.7 1.7-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2V14h-.2a1.7 1.7 0 0 0-1.6 1Z"/>',
      shuffle: '<path d="M4 7h2.3c3.6 0 4.4 6 8 6H20M17 4l3 3-3 3M4 17h2.3c1.2 0 2.1-.6 2.8-1.5M17 14l3 3-3 3"/>',
      previous: '<path d="M6 5v14M10 12l9-7v14l-9-7Z"/>',
      next: '<path d="M18 5v14M14 12 5 5v14l9-7Z"/>',
      repeat: '<path d="M4 7h14l-3-3m3 3-3 3M20 17H6l3 3m-3-3 3-3"/>',
      repeatOne: '<path d="M4 7h14l-3-3m3 3-3 3M20 17H6l3 3m-3-3 3-3M10.5 11.5 12 10v4"/>',
      play: '<path d="m8 5 11 7-11 7V5Z" fill="currentColor" stroke="none"/>',
      pause: '<path d="M8 5v14M16 5v14" stroke-width="2.5"/>',
      volume: '<path d="M4 10h3l5-4v12l-5-4H4v-4Zm12 2.5c1.4-1.3 1.4-3.7 0-5M18.5 7c2.2 2 2.2 8 0 10"/>',
      mute: '<path d="M4 10h3l5-4v12l-5-4H4v-4Zm13 0 4 4m0-4-4 4"/>',
      lyrics: '<path d="M5 5h14M5 10h14M5 15h8"/><path d="M17 16v4m0 0a2 2 0 1 1-2-2m2 2v-6l3-1"/>',
      queue: '<path d="M4 6h11M4 11h11M4 16h7"/><path d="M17 16h4M17 20h4"/>',
      close: '<path d="m6 6 12 12M18 6 6 18"/>',
      plus: '<path d="M12 5v14M5 12h14"/>',
      trash: '<path d="M5 7h14M10 4h4l1 3H9l1-3Zm-3 3 1 13h8l1-13M10 11v6m4-6v6"/>',
      down: '<path d="m6 9 6 6 6-6"/>',
      more: '<circle cx="5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1" fill="currentColor" stroke="none"/>',
      equalizer: '<path d="M5 14V10m4 7V7m4 10V5m4 9v-4" stroke-width="2.2"/>',
    };
    function trackKey(song) { return String(song?.id || song?.videoId || song?.path || `${song?.title || ''}::${song?.artist || ''}`); }
    function artworkVariants(song) {
      const variants = Array.isArray(song?.thumbnailVariants) ? song.thumbnailVariants : [];
      return variants.map(item => {
        const url = typeof item === 'string' ? item : item?.url;
        const dimensions = typeof url === 'string' ? artworkDimensions.exec(url) : null;
        return { url, size: Math.max(Number(item?.width) || 0, Number(item?.height) || 0,
          Number(dimensions?.[1]) || 0, Number(dimensions?.[2]) || 0) };
      }).filter(({ url }) => typeof url === 'string' && url.trim()).sort((a, b) => a.size - b.size);
    }

    function sizedArtwork(value, size) {
      if (!size || !/^https:\/\//i.test(value)) return value;
      const url = URL.parse(value);
      if (!url || !artworkHosts.test(url.hostname)) return value;
      const dimensions = artworkDimensions.exec(url.pathname);
      if (!dimensions) return value;
      const width = Number(dimensions[1]);
      const height = Number(dimensions[2]);
      const scale = size / Math.max(width, height);
      if (!Number.isFinite(scale) || scale <= 0) return value;
      url.pathname = url.pathname.replace(artworkDimensions, `=w${Math.max(1, Math.round(width * scale))}-h${Math.max(1, Math.round(height * scale))}`);
      return url.href;
    }

    function artUrl(song, { card = false, size = card ? 'card' : 'thumbnail' } = {}) {
      const variants = artworkVariants(song);
      const best = [song?.highResThumbnail, song?.thumbnailLarge, variants.at(-1)?.url, song?.artwork];
      const cardVariant = variants.find(variant => variant.size >= artworkSizes.card)?.url;
      const candidates = size === 'expanded' || size === 'card'
        ? [size === 'card' && cardVariant, ...best, song?.thumbnailMedium, song?.thumbnail, song?.art]
        : size === 'compact'
          ? [song?.thumbnailMedium, variants.find(variant => variant.size >= artworkSizes.compact)?.url, song?.thumbnail, song?.art, ...best]
          : [song?.thumbnail, variants[0]?.url, song?.thumbnailMedium, song?.art, ...best];
      const value = candidates.find(candidate => typeof candidate === 'string' && candidate.trim());
      if (!value) return FALLBACK_ART;
      const source = value.trim();
      const target = size === 'card' || size === 'expanded' ? artworkSizes[size] : undefined;
      return /^(https?:|file:|data:)/i.test(source) ? sizedArtwork(source, target) : `file://${encodeURI(source)}`;
    }
    function artworkSources(song) { return { low: artUrl(song, { size: 'compact' }), high: artUrl(song, { size: 'expanded' }) }; }
    function formatTime(value) { const seconds = Math.max(0, Math.floor(Number(value) || 0)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; }
    function durationSeconds(song) { if (Number.isFinite(Number(song?.seconds))) return Number(song.seconds); const value = String(song?.duration || '0:00').split(':').map(Number); return value.length === 2 ? value[0] * 60 + value[1] : Number(value[0]) || 0; }
    function dedupe(items) { const seen = new Set(); return (items || []).filter((item) => { const key = trackKey(item); if (seen.has(key)) return false; seen.add(key); return true; }); }
    function promoteArtwork(image, highResolution) {
      if (!highResolution || highResolution === image.currentSrc || highResolution === image.src) return;
      const preload = new Image();
      let active = true;
      preload.src = highResolution;
      preload.decode().then(() => {
        if (active && image.isConnected) image.src = highResolution;
      }).catch(() => {});
      return () => { active = false; };
    }
    return { SESSION_GREETING, icons, trackKey, artUrl, artworkSources, formatTime, durationSeconds, dedupe, promoteArtwork };
  }
  return { create };
}));
