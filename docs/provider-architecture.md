# Playback provider architecture

Stage 2 keeps the existing Electron playback path and treats media preparation as a replaceable provider operation.

## Current order

1. For online playback, `ytdl` is attempted first as a direct-source provider. It resolves a Chromium-compatible audio-only URL with `@distube/ytdl-core`; the renderer assigns that URL to the native `HTMLAudioElement`, so playback can begin while bytes are still arriving.
2. If direct playback cannot be resolved, the existing complete-file path attempts `ytdl` and then `yt-dlp`. FFmpeg is only used on that fallback path to produce the existing MP3 cache format.

Each attempt has a bounded timeout, cancellation through an `AbortSignal`, structured error classification, and provider health telemetry. A single request timeout remains available for unrelated tracks; repeated failures are promoted to a bounded provider cooldown. Expected cancellation and track-specific format failures never affect provider availability. In-flight preparation for the same video is shared while active, and an aborted shared entry cannot accept new consumers.

The provider layer does not bypass YouTube restrictions and does not treat temporary media URLs as permanent cache entries. Direct playback is limited to the provider's supported, native-compatible source; cache finalisation and permanent retention remain part of the later cache-aware phase.

## Error classes

Provider errors currently distinguish cancellation, timeout, unavailable executable, network failure, format-unavailable, decipher/signature failure, and unknown errors. The observed decipher and `n` transform failures are therefore recorded against `ytdl`, allowing the fallback to run without making every later request pay the same failed-provider delay.

## Python timing

Python diagnostics are emitted on stderr and converted into performance events for script start, imports, client initialisation, network phases, and response preparation. The Electron `python-process` event remains the process spawn measurement; it must not be interpreted as the full provider request duration.

## Runtime compatibility

The project pins `@distube/ytdl-core` 5.2.2 together with Electron 42.0.0. Electron 42 bundles Node 24.15.0, satisfying ytdl-core 5.2.2's published runtime requirement. The tested 4.x line is runtime-compatible with Electron 38 but no longer reliably solves current YouTube responses, so it is not used. The yt-dlp fallback does not force a single YouTube player client; it lets the installed, authorized extractor select its client set. Seyn does not update or replace system-wide executables. FFmpeg remains isolated behind the ytdl provider because the existing MP3 cache contract still depends on it.

## Playback deadlines

Uncached online playback has one 25-second preparation deadline shared by direct resolution and fallback preparation. Provider attempts are capped at 12 seconds and receive the remaining request budget, so sequential provider failures cannot silently accumulate into an unbounded wait. Cached and local playback bypass this deadline.
