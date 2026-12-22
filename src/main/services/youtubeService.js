const { app } = require('electron');
const path = require('path');
const { CACHE_DIR_NAME } = require('../../shared/constants');
const { createYoutubeMetadataService } = require('./youtubeMetadataService');
const { createPlaybackPreparationService } = require('./playbackPreparationService');

const CACHE_DIR = path.join(app.getPath('userData'), CACHE_DIR_NAME);

function emitPerformanceMetric(metric) {
  console.info('[seyn-performance]', JSON.stringify({
    timestamp: new Date().toISOString(),
    ...metric,
  }));
}

const metadata = createYoutubeMetadataService({ emitPerformanceMetric });
const playback = createPlaybackPreparationService({ CACHE_DIR, emitPerformanceMetric });

function cancelRequest(requestId) {
  const playbackCancelled = playback.cancelRequest(requestId);
  const metadataCancelled = metadata.cancelRequest(requestId);
  return playbackCancelled || metadataCancelled;
}

module.exports = {
  ...metadata,
  ...playback,
  cancelRequest,
};
