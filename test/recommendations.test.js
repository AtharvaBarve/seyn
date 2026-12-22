const test = require('node:test');
const assert = require('node:assert/strict');
const { pickSeeds, rankRadioTracks } = require('../src/renderer/metadata/recommendations');

function song(videoId, title, artist) {
  return { id: videoId, videoId, title, artist, source: 'youtube-music' };
}

test('radio seeds favour likes and repeat plays across different artists', () => {
  const current = song('current', 'New track', 'Current Artist');
  const favourite = song('favourite', 'Favourite track', 'Favourite Artist');
  const sameArtist = song('same', 'Another track', 'Favourite Artist');
  const frequent = song('frequent', 'Frequently played', 'Third Artist');
  const local = { id: 'local', title: 'Local track', artist: 'Local file', source: 'local' };
  const seeds = pickSeeds({
    history: [sameArtist, local, frequent],
    likedSongs: [favourite, local],
    currentSong: current,
    playCounts: { frequent: 3, local: 50 },
  }, track => track.id);
  assert.deepEqual(seeds, [favourite, frequent, current]);
});

test('radio tracks interleave, skip known recordings and filter misleading artist prefixes', () => {
  const seed = song('seed', 'The End Of The World', 'SIENNA SPIRO');
  const seed2 = song('seed2', 'Another seed', 'Another Artist');
  const known = song('known', 'Played already', 'Other Artist');
  const alpha = song('a', 'First pick', 'Artist A');
  const beta = song('b', 'Second pick', 'Artist B');
  const alpha2 = song('a2', 'Next track', 'Artist A');
  const alpha3 = song('a3', 'Excess track', 'Artist A');
  const misleading = song('spam', 'SIENNA SPIRO, The End Of The Rain.', 'Another uploader');
  assert.deepEqual(rankRadioTracks([
    [seed, misleading, alpha, alpha2, alpha3],
    [beta, known, { ...beta, videoId: 'duplicate', title: 'SECOND PICK!' }],
  ], [seed, seed2], [known]), [beta, alpha, alpha2]);
});
