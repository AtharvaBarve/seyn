(function exposeRecommendations(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SeynRecommendations = api;
}(typeof window !== 'undefined' ? window : globalThis, () => {
  function normalize(value) {
    return String(value || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  function primaryArtist(track) {
    return normalize(String(track.artist || '').split(', ')[0]);
  }

  function pickSeeds({ history, likedSongs, playCounts, currentSong }, trackKey) {
    const likedIds = new Set(likedSongs.map(track => track.videoId));
    const currentId = currentSong?.videoId;
    const candidates = [currentSong, ...history, ...likedSongs].filter(track =>
      track?.source === 'youtube-music' && track.videoId);
    const score = track => (likedIds.has(track.videoId) ? 4 : 0)
      + (currentId === track.videoId ? 2 : 0)
      + Math.min(5, Number(playCounts[trackKey(track)]) || 0);
    candidates.sort((a, b) => score(b) - score(a));

    const seenArtists = new Set();
    const seenVideos = new Set();
    const seeds = [];
    for (const track of candidates) {
      const artist = primaryArtist(track);
      const knownArtist = artist && artist !== 'unknown artist';
      if (seenVideos.has(track.videoId) || (knownArtist && seenArtists.has(artist))) continue;
      if (knownArtist) seenArtists.add(artist);
      seenVideos.add(track.videoId);
      seeds.push(track);
      if (seeds.length === 3) break;
    }
    return seeds;
  }

  function rankRadioTracks(batches, seeds, knownTracks, limit = 10) {
    const seedArtists = new Set(seeds.map(primaryArtist).filter(Boolean));
    const seenIds = new Set([...seeds, ...knownTracks].map(track => track.videoId));
    const recordingKey = track => `${normalize(track.title)}|${primaryArtist(track)}`;
    const seenRecordings = new Set([...seeds, ...knownTracks].map(recordingKey));
    const artistCounts = new Map();
    const tracks = [];
    const rows = Math.max(0, ...batches.map(batch => batch.length));
    for (let index = 0; index < rows; index++) {
      for (const batch of batches) {
        const track = batch[index];
        if (!track?.videoId || !track.title || seenIds.has(track.videoId)) continue;
        const artist = primaryArtist(track);
        const recording = recordingKey(track);
        const titlePrefix = normalize(track.title.split(/[,：:]|\s[-–—]\s/, 1)[0]);
        if (titlePrefix !== artist && seedArtists.has(titlePrefix)) continue;
        if (seenRecordings.has(recording) || (artistCounts.get(artist) || 0) >= 2) continue;

        seenRecordings.add(recording);
        seenIds.add(track.videoId);
        artistCounts.set(artist, (artistCounts.get(artist) || 0) + 1);
        tracks.push(track);
        if (tracks.length === limit) return tracks;
      }
    }
    return tracks;
  }

  return { pickSeeds, rankRadioTracks };
}));
