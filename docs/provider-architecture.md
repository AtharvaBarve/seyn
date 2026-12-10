# Playback provider architecture

Stage 2 keeps the existing Electron playback path and treats media preparation as a replaceable provider operation.

## Current order

1. For online playback, `ytdl` is attempted first as a direct-source provider. It resolves a Chromium-compatible audio-only URL with `@distube/ytdl-core`; the renderer assigns that URL to the native `HTMLAudioElement`, so playback can begin while bytes are still arriving.
2. If direct playback cannot be resolved, the existing complete-file path attempts `ytdl` and then `yt-dlp`. FFmpeg is only used on that fallback path to produce the existing MP3 cache format.

Each attempt has a bounded timeout, cancellation through an `AbortSignal`, structured error classification, and provider health cooldown. Repeated failures temporarily skip that provider, while a successful attempt resets its health state. In-flight preparation for the same video is shared so playback and another request do not download it twice.

The provider layer does not bypass YouTube restrictions and does not treat temporary media URLs as permanent cache entries. Direct playback is limited to the provider's supported, native-compatible source; cache finalisation and permanent retention remain part of the later cache-aware phase.

## Error classes

Provider errors currently distinguish cancellation, timeout, unavailable executable, network failure, format-unavailable, decipher/signature failure, and unknown errors. The observed decipher and `n` transform failures are therefore recorded against `ytdl`, allowing the fallback to run without making every later request pay the same failed-provider delay.

## Python timing

Python diagnostics are emitted on stderr and converted into performance events for script start, imports, client initialisation, network phases, and response preparation. The Electron `python-process` event remains the process spawn measurement; it must not be interpreted as the full provider request duration.

## Runtime compatibility

`@distube/ytdl-core` was updated to the current 5.x line after confirming the old 4.x dependency was stale. The published 5.2.2 package declares Node 22.22.2 or newer; the project’s packaged Electron runtime must be verified against that engine before release. FFmpeg remains isolated behind the ytdl provider because the existing MP3 cache contract still depends on it.
