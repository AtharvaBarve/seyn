const { randomUUID } = require('node:crypto');
const fs = require('fs');
const { performance } = require('perf_hooks');
const ytdlDefault = require('@distube/ytdl-core');
const ffmpegDefault = require('fluent-ffmpeg');
const { ProviderError } = require('./providerErrors');

function createYtdlProvider({ resolveExecutable, ytdl = ytdlDefault, ffmpeg = ffmpegDefault, emitMetric = () => {} }) {
  return {
    id: 'ytdl',
    capabilities: {
      directStream: true,
      completeAudioFile: true,
      outputFormats: ['audio/mpeg', 'audio/mp4', 'audio/webm', 'audio/ogg'],
    },
    timeoutMs: 12_000,

    async isAvailable() {
      // Direct playback does not require FFmpeg. The complete-file fallback
      // resolves it only when that path is actually selected.
      return Boolean(ytdl);
    },

    async resolveSource(request) {
      const startedAt = performance.now();
      if (request.signal?.aborted) {
        throw new ProviderError('cancelled', 'Playback provider cancelled', { providerId: 'ytdl' });
      }
      if (typeof ytdl?.Ytdl !== 'function' && typeof ytdl?.getInfo !== 'function') {
        throw new ProviderError('unavailable', 'Direct playback API is unavailable', { providerId: 'ytdl' });
      }

      const classApi = typeof ytdl?.Ytdl === 'function';
      const client = classApi ? new ytdl.Ytdl() : null;
      const info = classApi
        ? await client.getInfo(request.videoUrl, { signal: request.signal })
        : await ytdl.getInfo(request.videoUrl, { signal: request.signal });
      const formats = Array.isArray(info?.formats) ? info.formats : [];
      const selected = !classApi && typeof ytdl.chooseFormat === 'function'
        ? [ytdl.chooseFormat(formats, { quality: 'highestaudio', filter: 'audioonly' })]
        : formats;
      const compatible = selected
        .filter((format) => format?.hasAudio && !format?.hasVideo && format.url)
        .filter((format) => /^(audio\/(mpeg|mp4|webm|ogg|aac)|video\/webm)/i.test(format.mimeType || ''))
        .sort((a, b) => (b.audioBitrate || b.bitrate || 0) - (a.audioBitrate || a.bitrate || 0));
      const format = compatible[0];
      if (!format) {
        throw new ProviderError('format-unavailable', 'No Chromium-compatible audio format is available', {
          providerId: 'ytdl',
          retryable: false,
        });
      }
      emitMetric({
        requestId: request.requestId,
        operation: 'provider-resolution',
        providerId: 'ytdl',
        phase: 'direct-source',
        durationMs: performance.now() - startedAt,
        mimeType: format.mimeType,
      });
      return {
        type: 'http-stream',
        url: format.url,
        mimeType: format.mimeType || '',
        providerId: 'ytdl',
      };
    },

    prepare(request) {
      const startedAt = performance.now();
      const temporaryPath = `${request.filePath}.${randomUUID()}.part`;
      let stream;
      let command;
      let aborted = false;

      const cleanup = () => {
        try { if (fs.existsSync(temporaryPath)) fs.unlinkSync(temporaryPath); } catch (error) { /* best effort */ }
      };

      return new Promise(async (resolve, reject) => {
        const onAbort = () => {
          aborted = true;
          stream?.destroy(new Error('Playback provider cancelled'));
          command?.kill('SIGTERM');
          cleanup();
          reject(new ProviderError('cancelled', 'Playback provider cancelled', { providerId: 'ytdl' }));
        };
        request.signal?.addEventListener('abort', onAbort, { once: true });

        try {
          const ffmpegExecutable = await resolveExecutable('ffmpeg');
          ffmpeg.setFfmpegPath(ffmpegExecutable);
          if (request.signal?.aborted) return onAbort();
          if (typeof ytdl === 'function') {
            stream = ytdl(request.videoUrl, { quality: 'highestaudio', filter: 'audioonly' });
          } else if (typeof ytdl?.Ytdl === 'function') {
            const client = new ytdl.Ytdl();
            const info = await client.getInfo(request.videoUrl, { signal: request.signal });
            if (aborted) return;
            emitMetric({
              requestId: request.requestId,
              operation: 'provider-resolution',
              providerId: 'ytdl',
              phase: 'response',
              durationMs: performance.now() - startedAt,
            });
            stream = client.download(info, {
              quality: ytdl.Quality?.HighestAudio || 'highestaudio',
              filter: { hasAudio: true, hasVideo: false },
              signal: request.signal,
            });
          } else {
            throw new Error('Unsupported @distube/ytdl-core API');
          }
          stream.once('response', () => emitMetric({
            requestId: request.requestId,
            operation: 'provider-resolution',
            providerId: 'ytdl',
            phase: 'stream-response',
            durationMs: performance.now() - startedAt,
          }));
          stream.once('error', reject);
          command = ffmpeg(stream)
            .audioBitrate(128)
            .format('mp3')
            .on('end', () => {
              request.signal?.removeEventListener('abort', onAbort);
              if (aborted) return cleanup();
              try {
                fs.renameSync(temporaryPath, request.filePath);
                emitMetric({
                  requestId: request.requestId,
                  operation: 'ffmpeg',
                  providerId: 'ytdl',
                  phase: 'completed',
                  durationMs: performance.now() - startedAt,
                });
                resolve(request.filePath);
              } catch (error) {
                cleanup();
                reject(error);
              }
            })
            .on('error', reject)
            .save(temporaryPath);
        } catch (error) {
          request.signal?.removeEventListener('abort', onAbort);
          cleanup();
          reject(error);
        }
      }).catch((error) => {
        cleanup();
        throw error;
      });
    },
  };
}

module.exports = { createYtdlProvider };
