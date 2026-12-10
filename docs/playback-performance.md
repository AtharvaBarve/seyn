# Playback performance instrumentation

Stage 1 adds diagnostic logging without changing the playback pipeline. Metrics are emitted to the Electron renderer/main-process consoles with the prefix `[seyn-performance]` as JSON objects.

## Request identifiers

Playback attempts use IDs such as `playback-<timestamp>-<sequence>`. Search, lyrics, recommendation, and similar-track requests use their own IDs. Main-process media and Python metrics retain the originating ID where the request crosses IPC.

## Metrics

| Operation | Phases | Meaning |
| --- | --- | --- |
| `playback-selection` | `selected` | User selection and queue-transition context |
| `cache-lookup` | `hit`, `miss` | Main-process cached MP3 lookup |
| `provider-resolution` | `response`, `direct-source` | Provider response and direct-source resolution timing |
| `media-source-resolution` | `completed`, `error`, `cancelled` | Native-compatible source resolution before assigning the audio element |
| `python-process` | `spawned` | Executable resolution plus Python process spawn; not interpreter or network time |
| `python` | `script-start`, `imports-complete`, `client-ready`, `network-complete`, `response-ready` | Python interpreter/import/client/network/response phase timings |
| `provider` | `attempt`, `success`, `failure`, `cooldown-skip`, `unavailable` | Provider ordering, fallback, health and error-classification events |
| `ffmpeg` | `completed` | `ytdl` stream to MP3 completion, including FFmpeg work |
| `download-and-processing` | `completed` | Combined uncached `ytdl` transfer and FFmpeg output duration |
| `yt-dlp` | `completed` | Fallback extraction/conversion completion |
| `media-preparation-ipc` | `completed`, `error` | Renderer-visible source/file preparation round trip; includes `playbackSource` |
| `playback-startup` | `audio-ready`, `can-play`, `playing` | Time from selection to native audio events |
| `buffering` | `waiting`, `recovered` | Buffer underrun events and recovery duration |
| `metadata-*` | `completed`, `error` | Search, lyrics, similar-track, and recommendation request timing |

`playing` is treated as a Time to First Audio approximation. It does not prove that sound has reached the physical speakers.

## Collection protocol

Collect separate samples for local, cached, and uncached online playback. For each class, record at least median and p95 values for `playback-startup` `playing`, `cache-lookup`, `media-preparation-ipc`, and buffering recovery. Do not mix cold Python/process startup samples with warm executable-cache samples.

The current Stage 1 work does not claim benchmark results because no deterministic playback session was run in this environment. A future benchmark should use an authorised local HTTP media server and fixed test audio, then correlate events by `requestId`.
