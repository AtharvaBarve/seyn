const fs = require('fs');
const { performance } = require('perf_hooks');
const { spawn } = require('child_process');
const { ProviderError } = require('./providerErrors');

function createYtDlpProvider({ resolveExecutable, emitMetric = () => {} }) {
  return {
    id: 'yt-dlp',
    capabilities: { directStream: false, completeAudioFile: true, outputFormats: ['mp3'] },
    timeoutMs: 30_000,

    async isAvailable() {
      await resolveExecutable('yt-dlp');
      return true;
    },

    prepare(request) {
      const startedAt = performance.now();
      const temporaryPath = `${request.filePath}.${request.requestId || process.pid}.part.mp3`;
      const args = [
        '--no-playlist',
        '--no-warnings',
        '--newline',
        '--extractor-args', 'youtube:player_client=android',
        '--format', 'bestaudio/best',
        '--extract-audio',
        '--audio-format', 'mp3',
        '--audio-quality', '0',
        '--output', temporaryPath,
        request.videoUrl,
      ];
      let child;
      let stderr = '';
      let aborted = false;
      const cleanup = () => {
        try { if (fs.existsSync(temporaryPath)) fs.unlinkSync(temporaryPath); } catch (error) { /* best effort */ }
      };

      return new Promise(async (resolve, reject) => {
        const onAbort = () => {
          aborted = true;
          child?.kill('SIGTERM');
          cleanup();
          reject(new ProviderError('cancelled', 'Playback provider cancelled', { providerId: 'yt-dlp' }));
        };
        request.signal?.addEventListener('abort', onAbort, { once: true });

        try {
          const executable = await resolveExecutable('yt-dlp');
          if (request.signal?.aborted) return onAbort();
          child = spawn(executable, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
          child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
          child.on('error', reject);
          child.on('close', (code) => {
            request.signal?.removeEventListener('abort', onAbort);
            if (aborted) return;
            if (code === 0 && fs.existsSync(temporaryPath)) {
              try {
                fs.renameSync(temporaryPath, request.filePath);
                emitMetric({
                  requestId: request.requestId,
                  operation: 'yt-dlp',
                  providerId: 'yt-dlp',
                  phase: 'completed',
                  durationMs: performance.now() - startedAt,
                });
                resolve(request.filePath);
              } catch (error) {
                cleanup();
                reject(error);
              }
              return;
            }
            cleanup();
            reject(new Error(stderr.trim() || `yt-dlp exited with code ${code}`));
          });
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

module.exports = { createYtDlpProvider };
