# Seyn from the first click to the first sound

This edition expands the existing workspace study guide. Start with the worked lesson below. The numbered reference chapters that follow explain the implementation in detail. Code links are relative to the repository root. Examples use invented tracks and timings.

## First lesson · Explain one song all the way through

Imagine the interviewer has never used Electron. Open with what the listener does.

> A user can choose a song from their laptop or search online, arrange what plays next, and keep listening while moving between views. The difficult part is that the title may appear instantly while obtaining playable audio takes time. Seyn separates choosing a track, preparing its source and actually starting playback. That separation lets it reuse the same controls across sources and handle a user changing their mind halfway through a request.

On paper draw this diagram. Explain each arrow with a verb.

```text
Listener selects a search result
          |
          v
React view -> renderer.js -> queue model + playback controller
                                  |                       |
                          requests a source         controls one <audio>
                                  |                       ^
                         preload.js exposes API          |
                                  | IPC                   |
                                  v                       |
                    Electron main IPC handler             |
                                  |                       |
                      YouTube service returns a path or URL
                         |                |
                    disk cache      provider registry
                                          |
                                   external media tools
```

A local selection takes a shortcut from the controller to audio. The main process previously supplied file details during the folder scan. For streaming, Chromium uses the returned URL to request media. For a prepared file, Chromium reads from disk. This explains why IPC messages can stay small. The audio bytes do not need to travel through React state.

### Scene 1 · What is a song?

Suppose a listener searches for “Blue Sky” and clicks the second result. Separate five identities before explaining the functions.

| Identity | Example | Question it answers |
| --- | --- | --- |
| Search token | S7 | Should these results still replace the list? |
| Track key | video ID V or a local path | Is this the song I already liked? |
| Queue entry | Q2 or Q9 | Which occurrence of the same song should move? |
| Playback request ID | P41 | Which operation should the main process cancel or log? |
| Controller token | 41 | Does this asynchronous result belong to the latest selection? |

These examples abbreviate the real IDs. The request ID and token have independent values. A sixth concept, the audio URL, can change during a single playback request. Saving that URL as a permanent song identifier would break when the provider replaces it.

Read [renderer.js](renderer.js) at lines 233, 531–582 and 442 onward. Follow the data in this order.

1. Search trims the query, chooses a provider category, cancels earlier search work, clears old results and marks the request as loading. A token guards both success and failure. An old error could otherwise erase a newer successful result.
2. A result contains metadata. The UI can display its title without obtaining a playback URL. This avoids preparing audio for every search row.
3. The click passes a key. `playSearchTrack` looks up the track and passes the result list to `playSong`. The list supplies context for Next. Selecting an entry already in the queue instead uses `playEntry` to move the existing cursor.
4. `startPlayback` cancels old theme and lyric work, resets the lyric cursor, tells main which video is active and passes a shallow copy of the song to playback. Attaching lyrics to the active object should leave the search row untouched. Nested objects would still be shared.
5. In [playbackController.js](src/renderer/playback/playbackController.js) lines 68–155, selection advances a token, establishes a deadline, asks to cancel the previous request, updates queue position, removes old listeners and resets the audio element. The UI can now show the intended song as preparing.
6. Source resolution produces a path or temporary URL. Assignment installs error handling and restores volume. Only a successful, still-current play command publishes playing and calls the readiness callback for the first time.
7. `trackReady` updates counts and history, starts theme and lyrics work and can refresh Home recommendations. A successful start counts even if the listener skips after one second. If the product needed a “listened for 30 seconds” metric it would require a separate rule accounting for seeks and pauses.

### Scene 2 · A race you can demonstrate on a whiteboard

| Illustrative time | Event | Why the result is correct |
| --- | --- | --- |
| 0 ms | User selects online A. Token becomes 41. | A waits for a provider. |
| 80 ms | User selects local B. Token becomes 42. | Cancellation is sent for A. B can start immediately from disk. |
| 110 ms | B starts. | B receives the successful start callback. |
| 600 ms | A's old result arrives. | The captured 41 differs from 42. The controller returns before assigning A. |

Explain the JavaScript behind this. Each call to `play` has a fresh local `currentToken`, while the controller's outer `token` is shared across calls. A closure lets a callback retain the local value after an await. Await suspends this invocation and gives other events a chance to run. A single JavaScript event loop can therefore experience a race.

**Follow-up — why have several guards?** Cancellation can save resources. The selection token handles late results. The command counter protects the delayed completion of an individual `audio.play()` call. The cleanup function identity distinguishes two successive sources for one selection. The `notified` flag prevents recovery from counting a second start. Each guard answers a different question.

**How to prove it** — Use a fake audio element and a Promise whose resolution the test controls. Begin A, begin B, resolve B, then release A. Check the final source, current status, readiness notifications and listener count. Repeat with A rejecting late. See [controller tests](test/playbackController.test.js). This is stronger evidence than repeatedly clicking fast and hoping to hit the race.

### Scene 3 · Three failures that sound identical to the listener

| Symptom | What to inspect | What the implementation can do |
| --- | --- | --- |
| Search shows nothing | Query, source, search token, ready versus error, Python output | Display an empty successful result separately from failure |
| Track stays in preparation | Cache lookup, provider attempts, remaining deadline, complete-file work | Try an eligible provider within the remaining budget |
| Song starts and then stops | Audio error event, source type, retry flag, playback position | For a direct stream, resolve once more and try to restore time after metadata loads |

A 25-second deadline is an absolute timestamp. If preparation consumes 17 seconds, a subsequent provider with a 20-second allowance has at most about eight seconds left under that deadline. The registry takes the smaller allowance. This example describes budget arithmetic. Browser startup and network buffering can have their own delays. Avoid promising sound in 25 seconds.

Study the branching carefully. An initially unusable resolution can reach `downloadAudio`. A thrown exception goes to the catch block. An assigned direct stream that fails uses the separate recovery path, which requires a fresh valid direct result. Once playback has started, that recovery can receive a new deadline. Failed recovery reports an error. This difference is a good answer to “Does every failure trigger a download?”

### Scene 4 · Predict the data after A, B, A

Start with empty history. Successfully start A, then B, then start A again as a fresh request. The stored history order is B, A. Counts are A = 2 and B = 1. A keeps its first recorded timestamp. Pausing and resuming A leaves both counts unchanged. A title sort can display A, B while the underlying history order stays intact. The sorted copy is cached by the history array reference in a WeakMap. Replacing the array on edits matters because that reference identifies which sorted copy is valid.

A queue can separately contain A₁, B, A₂. Removing A₂ by entry ID leaves A₁ alone. When the selection starts from a bare track, matching a repeated track can find the first occurrence. An existing queue entry ID gives the precise position. A playlist rejects duplicate keys. These distinctions come from different product requirements for each collection.

### Scene 5 · Calculate a recommendation by hand

Assume all these tracks come from YouTube Music.

| Track | Artist | Liked bonus | Current bonus | Count contribution | Score |
| --- | --- | ---: | ---: | ---: | ---: |
| A | Mira | 4 | 0 | 5 from 18 plays | 9 |
| B | Mira | 4 | 2 | 2 | 8 |
| C | Sol | 0 | 0 | 5 from 6 plays | 5 |
| D | Nia | 0 | 0 | 1 | 1 |

The selected seeds are A, C and D. B scores well but repeats Mira. The current song receives a bonus without a guarantee of selection. Imagine the three radio responses are [X,Y], [Z,X] and [W,T]. With distinct eligible recordings except for X, the output is X,Z,W,Y,T. Taking one row from each list in turn gives later providers' results a chance even when the first list is long.

If one radio request rejects, `Promise.allSettled` lets the other results contribute. It still waits for all tasks to settle. A request identity check prevents an older batch replacing a newer batch. A key made from sorted seed IDs avoids duplicate work when only seed order changes. A tradeoff is that changed scores with the same seed set may leave the previous ordering in place.

This is explainable personalization. The external service supplies candidates. Seyn scores seeds and filters and mixes candidates locally. A limitation is that title-plus-artist matching can conflate two versions of a recording. To evaluate a proposed change, compare repeat rate, distinct artists in the top ten and how often listeners choose a recommendation. Those are proposed measurements.

### Scene 6 · Defend the design under pressure

**“What happens with 100,000 songs?”** Separate the work into scanning, storing, searching and rendering. The synchronous recursive folder walk can occupy Electron main. Virtualization reduces mounted DOM rows but leaves the scan, in-memory objects and sorting costs. Measure event loop delay and time to first visible rows. Consider an asynchronous batched scanner with cancellation, then an indexed persistent catalog if repeated scans dominate. Preserve stable track keys so playlists still work.

**“Can an apparently valid cache file still fail?”** Yes. The validator checks location, a regular file, a minimum of 128 bytes and recognizable header bytes. A truncated file may retain its header. A proposed improvement would invalidate an unreadable cache entry after a confirmed decode failure and attempt fresh preparation once. Test that it cannot loop or delete a user library file.

**“What happens if the app crashes during a save?”** Settings are serialized into a uniquely named temporary file in the same directory and renamed into place. The old primary is less exposed to a partial write. A backup gives another recovery option. The backup normally mirrors the latest successful save, so it is limited as an undo mechanism. The code does not explicitly sync writes to disk. Avoid guaranteeing recovery after every power failure.

**“How would you find a performance regression?”** Group by local, cache hit, direct and completed-file paths. Record selection to playing, provider duration, failure rate and cache-hit ratio. Compare the median and 95th percentile across repeated runs under comparable conditions. A fast median can hide a slower fallback affecting a minority of listeners. Include failed attempts as a separate rate to avoid making the system appear faster by dropping slow failures.

**“What did you personally contribute?”** Choose a real change you can show in a diff. State the original symptom, your hypothesis, the code you changed, how you tested it and one remaining limitation. Studying a feature lets you explain it. Only claim authorship when that matches your work.

## How to use the reference

For a first pass read chapters 1, 3, 4 and 5. For a backend interview focus on 6–9. For frontend depth use 10–13. For testing and mock questions use 14–16. Rehearse the race and recommendation examples without looking at the tables.

## 1. The pitch you can say out loud

### 30 seconds

> Seyn is a desktop music player for local audio, YouTube Music, and YouTube. Electron hosts the app and separates the UI from privileged filesystem and process operations. React renders the views, a JavaScript controller manages playback and the queue, and Chromium plays audio through one shared audio element. For online tracks, Seyn prefers valid cached audio, then attempts a direct audio source, and can fall back to preparing a complete MP3.

### Two minutes

> Seyn is a desktop player that brings local and online listening into one queue. The app supports search, playlists, likes, playback history, lyrics, and a local library. The interesting engineering problem is turning a track selection into a playable source while keeping the UI responsive and consistent. A local track can use its file directly. An online track crosses a narrow Electron preload API. The main process checks the audio cache and, on a miss, tries a provider that returns a temporary audio URL Chromium can play. If that resolution fails, the complete-file path can use an extractor and FFmpeg to produce an MP3.
>
> Each selection has a request ID and a generation token. The ID identifies work across processes, and the token stops an older response from changing the UI after the user picks another track. A request deadline bounds preparation, and provider health logic reduces repeated failures. Search and lyrics have their own short-lived metadata caches and can share work across callers.
>
> The UI is a hybrid built during an incremental React migration. React owns the views, and the renderer coordinator owns app actions and shared state. Individual views subscribe to snapshots so playback progress can update without rerendering the entire app. Large track lists render a window of rows, and user collections are saved in a local, versioned JSON file.

Change the ownership wording to match your actual contributions. Identify one design decision you personally made, one bug you can explain from reproduction through verification, and one piece you reviewed or integrated with assistance. You can use the pitches as structure and speak in your own words.

## 2. A full hour of interview material

| Minutes | What to explain | Follow-up to practice |
| --- | --- | --- |
| 0–5 | Product, what you built, local versus online audio | What problem did this solve for you? |
| 5–13 | Electron processes, startup, preload, IPC, local files | Why is file access handled in the main process? |
| 13–25 | Track click, cache hit, direct audio, MP3 fallback, native audio events | What happens when the second track is selected before the first resolves? |
| 25–34 | Provider adapters, shared work, deadlines, cooldown, cache eviction | Which work is safe to share? When should the underlying operation stop? |
| 34–43 | React migration, snapshots, queue identity, list virtualization and focus | What work still scales with all rows? |
| 43–50 | Python search and lyrics, persistence, likes, history, recommendations | How do an empty result and a failed request appear differently? |
| 50–55 | Artwork, theming, optional animation, accessibility | Why does artwork processing happen after playback is ready? |
| 55–60 | Tests, trade-offs, measurement, your next engineering step | Which claim can you back with a named test? |

Use a single running example. Search for a track, select it while another track is preparing, open lyrics, add it to a playlist, then load it again. That path gives you a natural reason to discuss nearly every subsystem.

## 3. Repository map and mental model

```text
Electron main process
  main.js → IPC handlers → settings, local library, cache, media, metadata
                               ↘ provider adapters / child processes
                 ↑ request / ↓ response or event
              preload.js
                 ↑ narrow window APIs
Chromium renderer
  index.html → renderer.js → controllers / queue / store
                        ↘ React views → buttons, routes, dialogs, lists
                        ↘ one HTMLAudioElement → audio events
```

| File or directory | What it owns |
| --- | --- |
| [package.json](package.json), [package-lock.json](package-lock.json) | App entry point, scripts, dependency declarations and resolved dependency graph, installer targets |
| [main.js](main.js) | Electron lifecycle, window creation, service composition, IPC registration |
| [preload.js](preload.js) | Renderer-facing capability APIs named `electronAPI` and `seynWindow` |
| [index.html](index.html) | CSP, styles, React mount point, the real audio element, script order |
| [renderer.js](renderer.js) | Shared state, dependency wiring, user action coordination, subscriptions and synchronization |
| [src/renderer/react](src/renderer/react) | Presentation, per-view subscriptions, local UI state, keyboard and focus handling |
| [src/renderer/playback](src/renderer/playback), [src/renderer/queue](src/renderer/queue) | Playback orchestration and queue rules |
| [src/main/ipc](src/main/ipc) | Privileged input boundary and request/response mapping |
| [src/main/services](src/main/services), [src/main/providers](src/main/providers) | Data and media operations, adapter selection, provider errors and health |
| [src/shared](src/shared) | Settings and ID normalization, constants, playback error policy |
| [scripts](scripts), [python-runtime](python-runtime) | Two project-owned Python helpers and bundled Python dependencies |
| [prototype/scripts](prototype/scripts) | Colour engine and browser colour utilities imported by the production theme wrapper |
| [test](test), [qa](qa) | Automated logic tests and separately launched Electron smoke harnesses |
| [youtube.js](youtube.js) | Older top-level helper. Trace production through the import in `main.js` to `src/main/services/youtubeService.js`. |

There are three useful kinds of identity.

| Identity | Example | What it answers |
| --- | --- | --- |
| Track key | A video ID or local path | Is this the same song across lists, Likes and the player? |
| Queue entry ID | `queue-<timestamp>-<sequence>` | Which occurrence of a track should be moved, removed, or played? |
| Request ID / generation token | `playback-…` / increasing integer | Which asynchronous attempt produced this result, and is it still current? |

A history row has a history entry ID. A new start of an already recorded track increments its play count and keeps the existing row.

## 4. Read the app from the first line that runs

### 4.1 Package scripts and process creation

`package.json` specifies `"main": "main.js"`. `npm start` runs the `prestart` hook, which builds the renderer, followed by `electron .`. Electron then reads the package entry point. `app.whenReady()` returns a Promise. The callback passed to `.then()` constructs services, registers IPC, creates the window, and schedules startup cleanup. Inside that callback the code registers window-controls IPC, creates the window, then creates and registers the other services in the same turn. `loadFile(entryPage)` starts loading the local HTML.

`BrowserWindow` owns the desktop window. It has an initial width and height, minimum dimensions, an icon, a preload path, and web preferences. `contextIsolation: true` separates the preload's JavaScript world from the page's world. `nodeIntegration: false` keeps Node's module API out of ordinary page JavaScript. The Linux root check rejects root launches so the intended Chromium sandbox posture can be retained. Context isolation, Node integration, and the Chromium sandbox are distinct mechanisms.

On most platforms `window-all-closed` quits the app. On macOS the process can remain active and recreate a window on `activate`. Linux enables the integrated title bar by default and can use native decorations with the project's command-line switch. The `maximize` and `unmaximize` events publish the window's state to the renderer.

### 4.2 Read this syntax literally

```js
const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const entryPage = path.join(__dirname, 'index.html');
...(customTitleBar ? { titleBarStyle: 'hidden' } : {}),
```

- `require('electron')` loads a CommonJS module. The braces on the left perform object destructuring, extracting four named properties into local bindings.
- `const` prevents rebinding the variable. Object properties can still change.
- `__dirname` is the current CommonJS file's directory. `path.join` builds an OS-aware path and normalizes separators.
- `condition ? valueA : valueB` chooses one expression. The object spread copies the chosen object's own enumerable properties into the window options. Spreading an empty object adds no options.
- `app.on('event', fn)` registers an event listener. `win.webContents` represents the window's web page and is the interface used to send the state event.
- `process.env.SEYN_CACHE_MAX_BYTES` is an environment variable. `Number(...)` converts its string value. The code accepts a finite nonnegative number or passes `undefined` to let the service use its default.

### 4.3 The bridge and one complete IPC round trip

```text
Renderer: window.electronAPI.getSettings()
  → preload: ipcRenderer.invoke('get-settings')
  → main: ipcMain.handle('get-settings', () => settings.read())
  → settingsService.read() returns a plain object
  → renderer's await resumes with that object
```

**IPC** means inter-process communication. These calls cross an Electron process boundary and carry serializable data. A channel string such as `get-settings` names a contract. `invoke` pairs with `handle` and returns a Promise. The performance-metric path uses `send` and `on` for a message with no application-level reply. Window state travels the other direction via `webContents.send` and `ipcRenderer.on`.

`contextBridge.exposeInMainWorld` installs named capabilities. For example, the page gets a function to open a music-folder chooser. The preload has access to Electron IPC and chooses which calls to bridge. The window state subscription wraps the original listener so the page callback receives only the state value, then returns a function to remove the same registered listener. The underscore in `(_, maximized)` is an ordinary parameter name used for an intentionally unused event object.

Main-process IPC handlers normalize request IDs and sources, check video IDs, cap search length, and map errors to result codes. An ID is accepted only if it contains 1–128 ASCII letters, digits, underscores, or hyphens. A provider-returned direct URL must use HTTPS and match the configured Google video hostname or a subdomain on a dot boundary. The renderer also validates direct-source URLs before assigning them to audio. The separate custom-window handler verifies the sender, main frame, exact entry URL, and supported action. Attribute that extra sender check to the window handler when describing the code.

**CSP** means Content Security Policy. The policy in `index.html` permits scripts from self and lists separate sources for styles, images, media, and connections. Browser resource policy complements the main-process validation. Media and image allowances support local paths and online resources. The React SVG helper inserts app-owned icon path strings with `dangerouslySetInnerHTML`. Treat those strings as trusted presentation data if you explain that API.

Files to open together for this section are [main.js](main.js), [preload.js](preload.js), [index.html](index.html), [registerIpcHandlers.js](src/main/ipc/registerIpcHandlers.js), [windowControls.js](src/main/ipc/windowControls.js), and [validation.js](src/shared/validation.js).

## 5. The most important walkthrough. From click to audio

### 5.1 The click and the queue

1. A track row exposes `data-track-index` and button actions such as `data-play`. Its parent handles bubbled clicks and finds the relevant elements with `closest()`.
2. A collection action translates the displayed row index to a track key where needed. `renderer.js` resolves the song through `findSong()`, including lists such as search, history, likes and playlists.
3. A selection from a list can replace the queue and set the cursor. History playback strips history-specific fields from the displayed tracks before passing the list along.
4. `startPlayback()` invalidates any pending theme extraction for the old artwork, cancels old lyrics requests, clears the lyric cursor, reports the selected video ID for cache protection, and passes a shallow copy of the song to the controller. The controller can attach lyrics to the active playback object while list rows continue to reference their own track objects.

### 5.2 Four playable paths

| Path | How it gets selected | What the audio element receives |
| --- | --- | --- |
| Local library | `song.source === 'local'` | A `file:` URL derived from the selected track's path |
| Completed cache hit | `resolve-playback-source` finds validated audio in user data | A local cached `file:` URL |
| Direct stream | `ytdl` resolves a compatible audio-only source and validation accepts it | A temporary HTTPS URL |
| Complete-file preparation | Direct resolution supplies no usable source and fallback succeeds | A local path to the final prepared MP3 converted to a `file:` URL |

Native audio gives the app decoding, buffering and playback controls through Chromium's `HTMLAudioElement`. There is one `<audio id="player" preload="metadata">` outside the React root. Both compact and expanded controls act on that element. Navigating to another route or expanding the player can remount UI components while the same audio element keeps playing. `preload="metadata"` is a hint about how much the browser should load ahead of playback when applicable.

**Path caveat.** Windows drive paths and UNC paths use different `file:` forms. The controller normalizes backslashes and percent-encodes `#` and `?` so a real filename cannot be misread as a URL fragment or query. For example, `My Song #1.mp3` needs an encoded hash. The smoke harness explicitly requests a fixture with a hash in its name.

### 5.3 The controller as a state machine

| State | Transition |
| --- | --- |
| `idle` | Startup before a track selection |
| `preparing` | Selection is registered, old audio stopped, new source being acquired or started |
| `playing` | The current `audio.play()` Promise fulfills |
| `paused` | Toggle pauses the element or the controller explicitly cancels |
| `ended` | Natural end with no next queue entry |
| `error` | The active attempt fails and its error is classified |

A state machine is a set of named states plus transitions. Here those states are represented by strings and coordinated by actions and events. The vocabulary helps you explain the flow even though there is no formal state-machine library.

In `play()`, `++token` increments the generation before taking its value. A new selection cancels the previous request by ID, pauses the player, removes `src`, calls `load()` to reset the media element, and starts a fresh source assignment. After an `await` it checks that the generation is still current. The `assign()` function checks again before changing `audio.src`. Each media source has cleanup functions for its event listeners. A second counter called `command` protects asynchronous play/resume operations against later pause or source replacement.

**Rehearse this race.** The user chooses A, then chooses B. A started a provider call and B increases the token. If A's provider call returns late, A's token differs from the current token. A cannot assign its result or publish an error over B. Request cancellation tries to save resources. The token preserves correctness even when a cancellation arrives late.

**Direct stream recovery.** A direct-source media error can request one refreshed direct URL. The controller remembers the position and attempts to seek back after `loadedmetadata`. Initial preparation keeps its existing deadline. Recovery after a successful start can use a fresh 25-second window. When direct resolution initially returns no usable source, the controller can enter complete-file preparation. A later media-element error follows the single direct-source refresh path and can end in an error state. These are separate branches.

**Transport.** Seek clamps a finite position to the media range. Volume uses the range 0–1 and tracks mute. The renderer remembers the last audible volume to support unmuting after the slider was at zero. The compact player volume action persists settings. Expanded-player changes adjust playback directly on that path. Natural `ended` triggers automatic queue advancement, and a manual Next uses manual queue rules.

**Playback readiness.** `audio.play()` is asynchronous and can reject. Successful start calls `onTrackReady` once for that attempt. This is where the app records history, updates artwork-derived theming, and starts fetching lyrics.

Read [playbackController.js](src/renderer/playback/playbackController.js), [playbackPolicy.js](src/shared/playbackPolicy.js), [renderer.js](renderer.js), and [PlayerViews.tsx](src/renderer/react/PlayerViews.tsx).

## 6. Online media. Providers, deadlines, errors, and shared work

### 6.1 Why use adapters

The media service handles cache lookup, path construction, sharing, provider coordination and logging. Each adapter owns the details of one external tool or library. The registry calls `isAvailable()` and the selected method on providers in order. This lets a test substitute a fake provider and exercise ordering, timing and failure behavior without depending on a real YouTube response.

| Adapter | Direct source | Complete file | Runtime detail |
| --- | --- | --- | --- |
| `ytdl` | Yes. Inspect formats, keep compatible audio-only candidates, favor higher reported bitrate | Yes. Read an audio stream and convert through FFmpeg to MP3 | `@distube/ytdl-core` supports a class-based API in the checked-in adapter, with a function-based compatibility branch |
| `yt-dlp` | The registry's direct resolution does not select it | Yes. Child process extracts audio and produces MP3 | Executable resolved from the environment or PATH. Its conversion path can also need system FFmpeg |

A **codec** encodes/decodes audio. A **container** packages encoded streams and metadata. A **MIME type** describes the content type, such as `audio/webm`. **Bitrate** describes bits per second. In the direct path the adapter filters provider formats for audio present, video absent, a URL, and a supported MIME family. Those checks improve compatibility. Actual decode and network success are determined by Chromium when it uses the URL.

**Streaming versus file preparation.** Direct streaming lets the browser begin while bytes still arrive. Complete-file preparation waits for the final on-disk output and then points audio at that file. FFmpeg is the media tool used for the `ytdl` conversion branch. `fluent-ffmpeg` is the JavaScript wrapper that configures/invokes the binary. The temporary direct URL stays in the playback path. Completed audio can be reused through the disk cache.

### 6.2 Deadlines and cancellation

The renderer supplies an absolute preparation deadline of about 25 seconds. The service caps a supplied deadline against its own current 25-second ceiling. The registry gives each attempt the smaller of its configured 12-second adapter cap and the remaining overall time. Availability checks consume the attempt budget too. A deadline is a wall-clock cutoff. A timeout is the maximum wait allotted to a particular operation.

For example, direct resolution taking 12 seconds leaves about 13 seconds for complete-file preparation. A further 12-second attempt would leave only about one second for the next provider. Provider health may skip an attempt if that provider is cooling down. Local and valid cache hits can assign audio without waiting for provider work. The 25-second budget applies to preparation, so it does not certify that audio has reached the speakers by that instant.

`AbortController` creates an `AbortSignal`. Request cancellation is forwarded to the active attempt's controller. Adapters can stop a stream or send `SIGTERM` to a child process. The registry races execution against cancellation and a timer. **`Promise.race` selects the first settled result.** Explicit abort logic is what asks the underlying work to stop. Each attempt removes its abort listener when done and the timer's `.finally()` clears the timer.

### 6.3 Provider health

Provider error classes include `cancelled`, `timeout`, `format-unavailable`, `decipher-failure`, `unavailable`, `network`, and `unknown`. The registry can report `all-providers-failed` with structured causes. Log messages redact HTTP(S) URLs in the provider error paths because direct media URLs can contain short-lived access parameters.

- User cancellation exits the registry without a cooldown.
- A classified non-retryable track-format error clears the consecutive failure streak and avoids a cooldown. The health service can still record failure information.
- One timeout is treated as request-scoped. Three consecutive qualifying failures reach the default threshold.
- A provider-wide failure can immediately set a cooldown. The backoff is based on `60_000 * 2 ** (failures - 1)`, capped at 10 minutes by default. A success resets the tracked state.
- Health is keyed by provider ID, so the same health state can affect both direct resolution and file preparation for that provider. That is an important trade-off if the two capabilities fail for different reasons.

### 6.4 Shared work by video ID

Suppose two callers request the same online track before the first result arrives. The service can share one direct resolution or one complete-file preparation rather than duplicate the external operation. A `Map` points from the video ID to the active entry and a `Set` tracks consumer IDs. Cancelling one consumer releases its interest. The last consumer can cause the shared operation to abort.

The direct-source `inFlightRequestStore.js` refuses joins to an aborted or settled entry. Its cleanup checks `entries.get(key) === entry` before removing the map item. If A aborts and B starts a replacement under the same key, A's later cleanup leaves B's entry intact. Media consumers generally await a shared Promise, and the renderer also guards stale results. Metadata uses per-consumer Promises, so it can reject a cancelling subscriber immediately while another subscriber continues.

Read [youtubeService.js](src/main/services/youtubeService.js), [providerRegistry.js](src/main/providers/providerRegistry.js), [providerHealthService.js](src/main/providers/providerHealthService.js), [providerErrors.js](src/main/providers/providerErrors.js), [ytdlProvider.js](src/main/providers/ytdlProvider.js), [ytdlpProvider.js](src/main/providers/ytdlpProvider.js), and [inFlightRequestStore.js](src/main/services/inFlightRequestStore.js).

## 7. The two data stores that get called a cache

| Property | Completed audio and artwork cache | Metadata cache |
| --- | --- | --- |
| Storage | Files under Electron user data | In-process `Map` objects |
| Key | Video ID in filenames | Category + source + normalized query, or video ID and language |
| Lifetime | Survives restart until removed or evicted | Lost on restart. Entries expire by TTL and by entry count |
| Eviction | Eligible files by oldest modification time | Successful hits move an entry to the newest position. Capacity removes the oldest map entry |
| Example | `<videoId>.mp3` and optional `<videoId>.jpg` | A search result array or a lyrics payload |
| Major objective | Reuse completed audio and manage disk footprint | Avoid repeating search and lyrics provider work |

A third cache exists in the colour subsystem. That one holds derived palettes keyed by artwork identity.

### 7.1 Disk cache invariants

- Completed media uses deterministic final filenames. A validated cache entry has the expected path, a file check, at least 128 bytes, and a recognizable header. The signature check recognizes examples such as ID3, an MP3 frame sync, Ogg, FLAC, and RIFF/WAVE. The final filename contract is MP3. The header check is a lightweight sanity test and does not decode the whole file.
- Provider output is initially written to a unique temporary name with a UUID and a `.part` or `.part.mp3` suffix. After success the provider renames it to the final filename. The final path appears after successful preparation rather than during every incremental write. The lookup can remove invalid final entries to permit rebuilding.
- Cache limit defaults to 1 GiB, which is 1,073,741,824 bytes. Automatic enforcement is invoked after a successful complete-file request via IPC. Candidates are eligible MP3 and JPG files ordered by oldest modification time, with exceptions for protected content and recognized temporary paths.
- Protected paths are built from the current video, liked and playlist videos, supplied valid IDs, and active preparation paths. The same set-building logic serves manual clear and automatic enforcement. If protected content or other ineligible files keep the cache oversized, the service reports `overLimit`.
- Startup cleanup targets recognizable old temporary files using the default 24-hour policy. Cleanup is best effort. The app schedules it using `setImmediate`.
- A thumbnail fetch may run after a successful download without holding the audio result. Its failure is separate from whether the audio was prepared.

**Atomic rename.** Publishing a completed temporary file by renaming it within the same directory avoids exposing the final filename while it is being written. That provides an atomic name change on the normal local-filesystem path. Full crash durability would require additional guarantees, such as explicit flushing, which the code does not implement.

**Cache trade-off to explain aloud.** Modification time is convenient to read from the filesystem. It approximates age since creation or modification. Playing a file does not necessarily update its modification time. True LRU, or least recently used, would need access tracking. This matters if a frequently played old file should survive an eviction.

### 7.2 Metadata cache, freshness, and concurrency

**TTL** means time to live. A metadata entry is stored with an expiration timestamp. On a successful hit, the service removes and reinserts the entry in the same `Map`, giving it recent position in insertion order. Time expiration and entry-count eviction solve different problems. Expiration limits staleness. Capacity limits growth.

| Metadata config | Maximum entries | Normal TTL | Empty TTL |
| --- | ---: | ---: | ---: |
| Search | 100 | 10 minutes | 30 seconds |
| Lyrics | 200 | 60 minutes | 30 seconds |
| Similar | 100 | 30 minutes | 30 seconds |
| Recommendations | 10 | 10 minutes | 30 seconds |

The search IPC handler accepts search, similar and recommendations categories. Unrecognized categories use search. The separate get-track-radio channel uses the recommendations category with a key containing the source and video ID.

Cache keys preserve the search source so the same words in Songs and Videos do not share the wrong response. A query such as `"  BLUE   SKY "` has a normalized key containing `blue sky`. Normalization trims, folds case, and collapses whitespace in the key. The provider receives the input query and applies its own formatting. The short TTL for an empty success avoids immediately repeating a known empty search and lets the app check again sooner.

On a cache miss, the metadata service binds each caller to a shared provider entry, which has its own request ID and a 10-second default timeout. The caller's request ID identifies the caller. The provider entry's request ID identifies the underlying operation and any registered Python child. A caller can be cancelled independently. When the last caller leaves, the service cancels the provider request, removes the entry and prevents late values from populating the cache. Failed requests skip successful-value insertion.

Read [cacheService.js](src/main/services/cacheService.js), [audioCacheValidation.js](src/main/services/audioCacheValidation.js), and [metadataService.js](src/main/services/metadataService.js).

## 8. Search, Python, lyrics, and recommendations

### 8.1 Walk the search data contract

```text
Search box → renderer search action
  → Songs selects youtube-music / Videos selects youtube
  → renderer metadata controller creates a caller ID
  → preload searchYouTube → main search-youtube handler
  → metadata cache or shared provider work
      Songs → Python ytmusic_search.py → ytmusicapi
      Videos → Node yt-search → mapped video results
  → { ok: true, value: tracks } or { ok: false, code }
  → active renderer token check → results, empty state, or retry state
```

The `search()` action trims input, cancels older search work, marks the view loading, then updates the search results only if its UI token still matches. Editing the query clears the token and results. Clearing the field also requests cancellation. Enter submits the text, and changing the search category can rerun the current query. A rendering state such as `ready` can legitimately contain zero tracks. Detailed requests represent provider failures through an `ok: false` envelope. The renderer controller converts that envelope into an error with a stable code. The handlers also support simpler return shapes for other callers.

**Result normalization.** Different providers have different field names. For example, `yt-search` provides an author object, and the Python helper builds an artist string from artist names. Main maps both responses to common presentation fields such as `id`, `videoId`, `title`, `artist`, `duration`, `thumbnail`, and `source`. Search and playback remain separate operations. A result generally identifies a track and describes it. Selecting it starts media preparation.

### 8.2 How Node talks to Python

The main process resolves an executable and calls `spawn(pythonExecutable, [scriptPath, ...args], options)`. Arguments are passed as an array. Python receives them through `argparse`. The Node process collects output chunks from streams. **stdout** carries machine-readable JSON, and **stderr** carries timing diagnostics and failure information. The parent waits for `close`, checks the exit code, and parses the collected stdout. An exit code of 0 is the helper's normal success signal. Node handles process errors and malformed JSON separately.

For YouTube Music, main formats the text with a `song` suffix and the Python script calls `ytm.search(query, filter="songs", limit=25)`. It converts song results to dictionaries, builds a few image variants and prints one JSON array. The Videos path uses `yt-search` and maps at most 25 video results.

The runtime service checks `SEYN_PYTHON`, `SEYN_FFMPEG` and `SEYN_YTDLP` overrides. Otherwise it uses platform-dependent executable candidates and `which` or `where.exe`, implemented through `execFile`. It caches successful resolutions. In development scripts are located in the repository. In installed builds the scripts and Python packages are in `process.resourcesPath`, and the child receives a `PYTHONPATH` pointing to the bundled dependencies. Bundling packages and bundling an interpreter are different packaging decisions. This checkout resolves a Python interpreter at runtime.

### 8.3 Read five lines of Python slowly

```python
from ytmusicapi import YTMusic
results = ytm.search(query, filter="songs", limit=25)
names = [artist.get("name") for artist in artists if artist.get("name")]
print(json.dumps(items))
if __name__ == "__main__":
    sys.exit(main())
```

- `from … import …` binds a particular exported name. `YTMusic()` constructs a client, and `ytm.search` calls a method on it.
- `filter="songs"` and `limit=25` are keyword arguments, supplied by name. The `=` in `results = …` assigns the return value.
- The square brackets around the `for` expression form a **list comprehension**. For each artist with a truthy name, include that name. `.get("name")` requests a dictionary value and returns `None` on a missing key unless a different default is supplied.
- `json.dumps(items)` serializes Python data to a JSON string. `print()` writes the string to stdout. Python `None` serializes to JSON `null`. A Python list and dict correspond to a JSON array and object.
- `__name__ == "__main__"` checks whether Python is running the file as the entry script. The indented block is the body of the `if`. `sys.exit(main())` uses the number returned by `main` as the exit status.
- The scripts also use `def` for function declarations, `try` and `except Exception as exc` for exception handling, `return` for a result, `or` for default selection, `nargs="+"` for one or more CLI argument values, and an `f"…{value}…"` string for interpolation.
- Other useful operators in the scripts include `results[:25]` for the first 25 items, `thumbnails[-1]` for the last item, `//` for floor division when choosing a middle index, and `isinstance(value, list)` for a runtime type check.
- `time.perf_counter()` measures intervals. Multiplying a duration in seconds by 1000 converts it to milliseconds. `file=sys.stderr, flush=True` writes diagnostics to stderr and flushes them promptly.

### 8.4 Lyrics from provider to highlighting

Only the YouTube Music route requests lyrics for a video. The Python helper finds a lyrics identifier through the watch playlist and asks for timed lyrics. It can return text alone, or text plus line objects with `text`, `start` and `end`. The timestamps supplied by the library are converted from milliseconds to seconds. Seconds match the unit used by `audio.currentTime`.

In the renderer, a lyrics token and a reference check keep a response tied to the track that requested it. Time updates choose the last line whose start is less than or equal to current playback position. The cursor publishes only when the active index changes. Highlighting follows line start times. The current implementation does not use the line's end time to clear the highlight during gaps. With sync enabled the panel subscribes to the cursor and scrolls to the active line, honoring reduced-motion preference for scrolling. Clicking a timed line or activating it with Enter or Space seeks to its start. Plain text and unavailable/error states have their own rendering paths.

### 8.5 Recommendations you can describe accurately

Continue Listening takes up to five unique history tracks. Home uses personalized or discovery recommendations, excludes the current song and falls back to a local library shelf if there are no usable recommendations. See [recommendations.js](src/renderer/metadata/recommendations.js) and the worked example above.

Eligible seeds come from current, history and liked YouTube Music songs. Take up to three distinct videos with distinct known primary artists. Radio results are interleaved, excluding known IDs and normalized recordings, limiting each artist to two and returning up to ten. Without seeds, two discovery searches supply candidates. See [recommendation tests](test/recommendations.test.js).

Read [metadataController.js](src/renderer/metadata/metadataController.js), [ytmusic_search.py](scripts/ytmusic_search.py), [ytmusic_lyrics.py](scripts/ytmusic_lyrics.py), [runtimeService.js](src/main/services/runtimeService.js), [LyricsPanel.tsx](src/renderer/react/LyricsPanel.tsx), and [HomeView.tsx](src/renderer/react/HomeView.tsx).

## 9. Local data. Library, settings, playlists, Likes, and history

### 9.1 Library scan

Settings or Library asks the preload to browse for a folder. Main uses a native Electron directory picker. On selection it scans the folder, persists the selected path and returns the song array. On startup `get-local-songs` uses the saved directory. The scanner walks directories recursively, reads directory entries synchronously, checks allowed extensions, derives a display title from the name, and uses the full path as the track ID. Unreadable directories are caught and skipped. The allowed extensions include MP3, WAV, FLAC, M4A, AAC, Ogg and Opus. Actual playback still depends on the contents and platform support. The artist label is `Local file` on scan output. Embedded artist, album and duration tags are outside the current scanner's work.

A recursive function calls itself with a smaller subproblem, here one child directory at a time. `withFileTypes: true` returns directory-entry objects with methods such as `isDirectory()`. `continue` skips the rest of the current loop iteration after processing a subdirectory. Given `n` directory entries, the scanner does a pass over the entries and stores tracks it recognizes. Large libraries can block the main process during synchronous traversal. As a design follow-up, discuss an asynchronous traversal or a worker, cancellation and progress reporting.

### 9.2 Settings and persistence

`createSettingsService(settingsPath, legacySettingsPath)` is a factory that closes over its paths. It returns `read`, `write` and `update` operations. The primary path is `app.getPath('userData')/settings.json`. Reads fall back to the legacy filename when the primary file is absent. Missing or unreadable data returns defaults. Runtime normalization fills absent fields, clamps volume, validates enumerated themes, and coarsely filters collection fields by type. `schemaVersion` is set to 1. This gives the app a versioned shape and compatibility defaults. Future structural changes would benefit from explicit migrations.

The renderer sends a patch, for example `{ volume: 0.5 }`. The service reads current settings, merges the patch, normalizes the result, writes a temporary file with mode `0o600`, and renames it to the destination. On systems that honor these permission bits, the requested mode grants read/write to the owner. A patch preserves other supported top-level fields. The merge is shallow: sending a collection means replacing that array value. It does not merge items by ID. Setting theme and several collection actions update visible state before persistence completes.

| Data | Shape in this checkout |
| --- | --- |
| Preferences | Volume, selected music path, auto-replay, lyric sync and dark/light/OLED mode |
| Likes | `liked` array of track keys, plus `likedSongs` array with track objects to render |
| Playlist | An object containing an ID, name and ordered songs |
| History | First successful start per track key with copied song fields, a history entry ID and playedAt timestamp |
| Play counts | Object keyed by track key, incremented on a successfully started attempt |
| Queue, active route, active media | Live renderer state |

### 9.3 User collections

**Like.** The renderer toggles a key and the corresponding saved track together. Controls in different views derive the same liked status from shared state. The stored track row gives Likes enough data to display a song when the originating search result is gone.

**Playlist.** Actions support create, delete, add, remove and track reorder. Creation trims names and generates a timestamp ID with collision handling within the current list. Within a playlist, adding a track already present is rejected by track key. Reorder clones the songs array, removes one entry with `splice`, and inserts it at the destination. Offset zero means remove. Drag handling can pass the expected original track reference so a late drop cannot unknowingly move another item from the same index. Changes replace the edited playlist object while preserving references for unaffected playlists.

**History.** See the A, B, A simulation above. A new playback request can increment the count even when the history row already exists.

**Playlist scope.** The current React playlist UI and playlist action model expose flat playlists.

Read [libraryService.js](src/main/services/libraryService.js), [settingsService.js](src/main/services/settingsService.js), [settingsActions.js](src/renderer/settings/settingsActions.js), [playlistActions.js](src/renderer/playlists/playlistActions.js), and [PlaylistsView.tsx](src/renderer/react/PlaylistsView.tsx).

## 10. The queue algorithm

A playlist is a saved collection. The queue is a mutable playback plan with a current entry, history before its cursor, and upcoming entries after it. Queue entries wrap a shallow track copy and their own entry ID. That lets the queue include two occurrences of the same song and still remove one specific occurrence.

- `replace` creates fresh queue entries from a source list, finds the selected song by track identity or inserts it, and resets the active shuffle order.
- `add` appends a new entry. If the queue had no current entry, the model can make the new entry current. `playNext` inserts immediately after the current cursor.
- `remove` rejects removal of the currently playing entry in the model. `clearUpcoming` removes the suffix while keeping the preceding history and current entry.
- `move` checks both indices and allows rearranging only upcoming entries. In shuffle mode it changes the active shuffled order. The original order can be recovered when shuffle is disabled.
- **Shuffle** copies the list and applies a Fisher–Yates-style swap loop to the suffix after the current track. It walks backward. At each position it chooses a random index from the remaining suffix and swaps the pair. The played prefix and selected track stay in place at initialization. The result is a stable plan until an action changes it, so Previous can navigate that order. Choosing an upcoming shuffled item directly can move it next to the cursor to preserve intervening items as unplayed.
- **Repeat** modes in the model are `off`, `one`, and `all`. Repeat one returns the current track only for automatic advancement. Repeat all can wrap at the end and start. The current transport exposes the auto-replay toggle, which sets `one` or `off`.
- Queue reordering is available through the panel's drag interactions and keyboard alternatives. The queue panel reads a derived snapshot and dispatches model actions through renderer callbacks.

**Worked example.** Use a queue of `[A, B, C, D]` with current B. Upcoming starts as `[C, D]`. `playNext(E)` gives `[C, D]` a new front and produces `[E, C, D]`. Removing D changes upcoming to `[E, C]`. With auto-replay on, natural completion of B picks B again. A manual Next still picks E. If the same song E was queued twice, each occurrence has a unique entry ID.

**Complexity.** Building and shuffling a queue is linear in the list size. Common cursor lookup uses `find` or `findIndex`, which scans linearly. Inserting and removing in arrays may shift elements. That implementation keeps the rules readable and is a useful basis for a performance discussion if queue sizes grow.

Read [queueModel.js](src/renderer/queue/queueModel.js), [QueuePanel.tsx](src/renderer/react/QueuePanel.tsx), and [queueModel.test.js](test/queueModel.test.js).

## 11. React, renderer state, and scalable UI

### 11.1 A hybrid renderer with explicit boundaries

`index.html` loads plain-JavaScript helper scripts and defers the generated React bundle and `renderer.js` in order. `renderer.js` loads settings, local tracks, cache information and the production theme controller, constructs the playback controller, installs global events, then calls `mountApp()`. React's `createRoot(container).render(...)` mounts into the app DOM node. The current UI chooses routes using a state field, so the route change is a React view selection inside the existing window.

`renderer.js` passes view props with a snapshot reader, a subscription callback, actions, and presentation helpers. React draws the shell and views. It does not directly perform privileged filesystem operations. An app-level and per-region error boundary can render fallback UI when a render fails and offer retry. React error boundaries do not generally catch arbitrary asynchronous errors from event handlers. Those need handling in the call path.

| Hook or API | Where it appears and why |
| --- | --- |
| `useSyncExternalStore(subscribe, getSnapshot)` | Reads coordinator-owned store slices, the lyric cursor, or root theme state |
| `useState` | Holds local component state such as focused row, dragged row or maximized status |
| `useRef` | Holds DOM elements and mutable values such as drag source or pending focus without scheduling a render |
| `useEffect` | Manages effects such as subscription and WebGL initialization, with cleanup on unmount |
| `useLayoutEffect` | Coordinates DOM-dependent work such as focus restoration, scroll positioning or progress wiring after DOM commit before paint |
| `useMemo` | Reuses derived array rows and liked-key sets while its dependencies stay stable |
| `useCallback` | Reuses callback identity for virtualizer key and range logic |
| `memo` | Gives React an opportunity to skip parent-driven rerenders for stable props |

A **prop** is an input passed to a component. **State** is data whose updates can trigger UI changes. A **hook** is a React API used to access rendering-related features. **Reconciliation** is React matching the new element tree with the previous one. A `key` helps React match siblings by identity. Keys matter for reorder, duplicate tracks, and avoiding unnecessary remounts.

### 11.2 Read `store.js` carefully

The store holds the current state and a `Set` of listeners. `setState` can receive an updater function or a patch. The coordinator's `publishState` uses `Object.assign` to mutate the existing top-level state and notify subscribers. Queue state also mutates internally. This is possible because the store notifies its listeners even when its root reference is retained.

`selectSnapshot(project)` creates a view-specific projection. When read, it compares the projected keys and their top-level values with `Object.is`. If they are unchanged, it returns the previous snapshot reference to React. A changed projection is shallow-frozen. The cached projection can be held through a `WeakRef` when unused, while the published snapshot is held strongly during active subscription. The first subscriber adds the projection publisher to the root listener set. The last unsubscribe detaches it and releases the strong published reference.

The distinction between **shallow** and **deep** matters. The outer snapshot is frozen, and nested track objects remain normal references. The selector compares field references. If state updates change an array's meaningful contents, publisher practices such as allocating a replacement array help React observe the change. Targeted selectors also reuse arrays when their meaningful contents still match. For example, a collection only receives likes that intersect its own tracks. A `WeakMap` caches track-key sets by track array identity. A like in a different collection can leave this collection's projection stable.

**Two update rates.** Playback progress updates the range element and text through registered DOM listeners. This avoids broadcasting each media tick as a shell render. Lyrics has another small subscription that changes when the highlighted index changes. Lower-frequency events, such as track choice and control changes, update the relevant store snapshots.

### 11.3 List virtualization and accessibility

When a reusable track collection has 100 or more rows, it uses `@tanstack/react-virtual`. The logical list still contains every row, but React mounts the visible range and overscan rows around it. The wrapper height represents the full list. Each mounted row is positioned with a vertical translation. The virtualizer estimates row size, measures mounted rows, and updates the layout as necessary. The current configuration estimates 58 pixels with a 3-pixel gap and 5 rows of overscan.

A virtual list can accidentally unmount a focused row or a native drag source. Seyn's range extractor explicitly includes the focused and dragged indices, even outside the usual range. Keyboard navigation calculates the destination, requests scrolling, and restores focus after the correct row mounts. Auto-scroll near the viewport edges allows a longer drag. The DOM provides `aria-posinset` and `aria-setsize` so a row can report its logical position and total count.

Track metadata still exists for the full collection. Row keys and other list-wide derivations can still cost O(n) when the collection changes. Virtualization primarily reduces mounted DOM, rendering, layout and image work. The 100-row threshold is a design choice to keep small lists simple.

**Event delegation.** One parent receives bubbled row clicks. `event.target` is the original target, such as a nested SVG path. `event.currentTarget` is the parent handling the event. `closest('button')` finds the actual action control, and `dataset` reads its `data-*` attributes. Guarding for an actual `Element`, verifying the row is contained in the handler's region and checking disabled buttons make the action resolution predictable.

Other accessibility mechanisms include native buttons, descriptive labels, `aria-pressed` for controls like Shuffle, tabs with arrow-key movement, native modal dialogs, focus restoration after panel closing, and `inert` on background or closed regions. Keyboard shortcuts include Ctrl/Cmd+K, Space for playback, and arrow keys for five-second seek when focus is outside controls that handle those keys. `aria-*` attributes communicate semantics. Browser behavior and keyboard event handling are still needed.

Read [store.js](src/renderer/state/store.js), [entry.tsx](src/renderer/react/entry.tsx), [TrackCollection.tsx](src/renderer/react/collection/TrackCollection.tsx), [VirtualList.tsx](src/renderer/react/collection/VirtualList.tsx), and [Dialogs.tsx](src/renderer/react/Dialogs.tsx).

## 12. Artwork, theming, CSS, and WebGL

### 12.1 Artwork display and derived colours are separate flows

1. `artUrl()` sorts supplied thumbnail variants and chooses a candidate according to display context. Compact controls can use small artwork. Cards and the expanded player can choose a larger variant. For specific recognized Google image hosts with encoded size parameters, the renderer can request a resized variant while preserving aspect ratio.
2. The expanded player shows the available lower-resolution image first. The renderer creates a detached `Image`, sets its source, awaits `decode()`, and only promotes it if the target image is still connected and the effect is active. The cleanup marks the promotion inactive. Images have fallback handling.
3. After audio starts, a separate theme controller samples the active artwork. The browser draws it onto a 64 × 64 canvas, which contains at most 4,096 sample pixels. Remote image loading for this path uses anonymous CORS. Drawing artwork to a canvas and reading pixels requires the resource to permit that use. When sampling fails, the engine can return a fallback palette.
4. Four-channel **RGBA** pixel data contains red, green, blue and alpha. The engine skips almost-transparent pixels and converts visible RGB values to packed **ARGB** form for the Material colour library.
5. **Quantization** reduces thousands of pixel values to a smaller representative set. Here Celebi quantization uses 128 colour slots, and Material's `Score` ranks candidate seeds. A seed colour is the input used to derive colour roles.
6. **HCT** means hue, chroma and tone. Hue describes the colour family, chroma describes its intensity, and tone describes lightness. The engine produces Material-derived light and dark role sets and selects foreground colours for use on accent roles. For example, `onPrimary` is the text/icon colour to use on `primary`. It verifies selected contrast pairs in the colour engine and its tests. A whole-app accessibility audit would also need to inspect actual rendered combinations.
7. The theme controller publishes variables such as `--accent`, `--glow` and `--on-primary` to the document root and sets `data-theme`. A new track increments a token so an old artwork extraction cannot repaint the current track's theme. A pending extraction uses the most recent selected mode when it applies.

The palette cache is bounded to 64 entries. Its read path returns cached values directly, so avoid calling it access-based LRU. The artwork sampler separately shares pending image loads and releases those references when the loads settle. The active colour engine is imported by the production wrapper despite its source files living under `prototype/`.

### 12.2 CSS vocabulary in actual use

| Syntax | Meaning in Seyn |
| --- | --- |
| `:root` and `--bg` | The document root defines variables used by descendants |
| `var(--accent)` | Read a CSS custom property's computed value |
| `[data-theme="light"]` | Attribute selector for a specific theme mode |
| `.track-row.current` | An element matching both classes |
| `[aria-expanded="true"]` | Style a control using its semantic state attribute |
| `:hover`, `:focus-visible` | Pointer hover and focus-indication states |
| `display: grid` | Arrange shell regions in rows and columns |
| `display: flex` | Arrange related items along an axis, such as player controls |
| `minmax(0, 1fr)` | Grid track with a zero minimum and flexible share of remaining space |
| `clamp(min, preferred, max)` | Constrain responsive dimensions |
| `@media (max-width: 1100px)` | Apply compact-window styles at the specified viewport threshold |
| `@media (prefers-reduced-motion: reduce)` | Respond to OS/browser motion preference |
| `app-region: drag` / `no-drag` | Enable desktop window dragging on a region while leaving interactive title-bar controls clickable |
| `pointer-events: none` | Let pointer input pass through the decorative background |
| `z-index`, `isolation: isolate` | Control stacking order within a stacking context |
| `aria-hidden="true"` on the decorative canvas | Exclude the decoration from the accessibility tree |
| `transform: translateY(...)` | Place a mounted virtual row at its logical height offset |
| `color-mix(in srgb, ...)` | Blend given CSS colours in the specified colour space |

### 12.3 Particle background in the current checkout

The React tree mounts one `Starfield` in the app shell, so route changes reuse it. It observes the root's `data-theme` and style attributes with a `MutationObserver`. A primitive snapshot string combines the theme and artwork seed colour. When those values change, React can supply updated colours to the particles. `window-layout.css` layers the decorative canvas behind the workspace, sidebar and player. The attribution file credits the React Bits-derived component.

**WebGL2** draws through a browser graphics context. Its shaders are programs written in GLSL, stored as JavaScript strings in this source. A **vertex shader** positions the corners of each particle and passes values along. A **fragment shader** determines the colour and alpha of the rendered fragments, the samples that contribute to a pixel. `vec2`, `vec3`, and `vec4` are vectors of two, three and four components. `mat3` is a matrix used for transforms. `in` marks inputs and `out` marks outputs in the GLSL program. A **uniform** is input shared by a draw call, for example time or camera settings. A per-instance **attribute** supplies values such as an individual particle's position and tint.

`Float32Array` stores packed numerical data for graphics buffers. A **VAO**, or vertex array object, describes how WebGL reads the buffers as attributes. `vertexAttribDivisor(location, 1)` advances that attribute per particle instance. `drawArraysInstanced(..., cloud.count)` draws repeated particle quads from common geometry and per-instance data, reducing separate draw calls. The reusable component includes optional links, shape, drift and interaction effects. The current wrapper configures 112 particles and a 30 FPS throttle target, with intro and click burst disabled.

The graphics setup lives in a React effect. Its frame loop stores changing values in refs and local state owned by the effect. `requestAnimationFrame` coordinates update callbacks with the browser. The code uses elapsed time to move particles and checks visibility to skip hidden work. Reduced motion renders a static frame. `ResizeObserver` updates the canvas backing size, `IntersectionObserver` tracks visibility, and the backing ratio is capped at two. Cleanup cancels animation, removes listeners, disconnects observers, and deletes buffers, vertex arrays and programs. If WebGL2 is unavailable the effect can return without drawing, leaving the app UI functional.

Read [productionTheme.js](src/renderer/theme/productionTheme.js), [colourEngine.js](prototype/scripts/colourEngine.js), [artworkSampler.js](prototype/scripts/artworkSampler.js), [Starfield.tsx](src/renderer/react/particles/Starfield.tsx), [Particles.jsx](src/renderer/react/particles/Particles.jsx), [window-layout.css](window-layout.css), and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## 13. JavaScript and TypeScript syntax atlas

Read each example as a sentence, then point to where the same idea appears in the project.

| Code or keyword | Read it this way |
| --- | --- |
| `let mainWindow` | Declare a block-scoped binding that can be assigned later |
| `const { read } = settings` | Extract the `read` property into a local binding |
| `({ audio, api } = {})` | Destructure a parameter object. Use an empty object when the argument is absent or `undefined` |
| `function createSettingsService(...) {}` | Declare a named function, here a factory that creates a configured service |
| `() => settings.read()` | Make a zero-argument callback that immediately returns the call result when invoked |
| `x => { doWork(x); }` | Single argument arrow function with a block. Returning a value from this shape requires `return` |
| `() => ({ value: 1 })` | Parenthesize an object literal to return it as an expression |
| `{ ...song, id: key }` | Shallow-copy song fields, then set or override `id` |
| `const { historyEntryId, playedAt, ...track } = song` | Extract the named fields and gather the remaining properties as a new object |
| `[...liked, key]` | Create an array with the existing entries followed by a new key |
| `(...groups) => ...` | Collect remaining arguments into an array called `groups` |
| `currentSong?.videoId` | Access the field only if the left side is neither `null` nor `undefined` |
| `cleanupSource?.()` | Invoke the callback if present. The expression has no call effect if the value is nullish |
| `value ?? defaultValue` | Use the fallback only for `null` and `undefined` |
| `value \|\| defaultValue` | Use the fallback for any falsy value, including `0`, `false`, `''` and `NaN` |
| `waitingAt ??= performanceNow()` | Assign a starting time only if one has not yet been set |
| `track && play(track)` | Call `play` only for a truthy track. `&&` returns an operand as a value |
| `!flag` / `!!value` | Negate truthiness / explicitly convert truthiness to a boolean |
| `===`, `!==` | Strict equality and inequality without type coercion |
| `Object.is(a, b)` | Same-value comparison used for snapshots. It treats `NaN` as equal to itself and distinguishes signed zero |
| `value instanceof Element` | Runtime instance/narrowing check before calling DOM methods |
| `typeof value === 'string'` | Runtime check for a primitive type |
| `'play' in button.dataset` | Test property presence, including a present attribute with an empty string |
| `` `playback-${Date.now()}` `` | Template literal, or backtick string with interpolated expression |
| `25_000` | Numeric separator for readability. The value is 25000 |
| `token++` / `++token` | Both increment. Postfix returns the old value, prefix returns the new value |
| `2 ** n` | Exponentiation, used for provider cooldown backoff |
| `seconds % 60` | Remainder, used for the seconds part of a time display |
| `header[1] & 0xe0` | Bitwise AND masks the high bits for an audio frame sanity check |
| `async function play() {}` | Define a function whose result is always a Promise |
| `await api.getSettings()` | Suspend this async control flow until the Promise settles. Other events can still run |
| `new Promise((resolve, reject) => {...})` | Adapt callback/event-driven work into Promise completion |
| `resolve(value)`, `reject(error)` | Fulfill or reject a Promise |
| `try ... catch ... finally` | Attempt work, handle an error, and run cleanup under both outcomes |
| `throw new Error('…')` | Interrupt the current flow with an error that a caller may catch |
| `void fetchLyrics(song)` | Discard the returned value deliberately. The callee still runs and is responsible for handling failures |
| `class ProviderError extends Error` | Define an Error subtype that can carry a code, provider ID and cause |
| `super(message)` | Initialize the parent Error constructor |
| `this.code = code` | Set a field on the current instance |
| `get activeRequestId() { ... }` | Define a property getter computed when read |
| `return { read, write, update }` | Property shorthand for named references exposed by the factory |
| `module.exports = {...}` | Make values available to CommonJS callers |
| `export function ...`, `import { ... }` | ES module declarations for sharing names between modules |
| `await import('./...')` | Dynamically load an ES module. Seyn uses this for the production theme module |
| `(function ...)(...)` | Immediately invoked function expression, used to publish helpers to Browser globals and CommonJS tests |
| `Object.freeze(next)` | Prevent changes to the object's own properties. The freeze is shallow |
| `/^https:\/\//i.test(value)` | Test a regex anchored to the start of text. The `i` flag ignores case |
| `/\s+/g` | Match one or more whitespace characters. `g` applies replacement across the string |
| `String(seconds % 60).padStart(2, "0")` | Convert the seconds remainder to a string and left-pad it to two characters |
| `Number.isFinite(x)` | Check that the already supplied value is a finite number |
| `switch (action)`, `case`, `break` | Select a branch by matching a value and end the branch where needed |
| `for (const entry of entries)` | Iterate values from an iterable |
| `continue`, `break` | Skip this iteration / stop the loop |
| `break shelf` | Exit the outer loop labelled `shelf` in the Home shelf selector |

### Collections and algorithms

| API | Plain-English action |
| --- | --- |
| `.map(fn)` | Transform each input item into one output item |
| `.filter(fn)` | Keep all items that pass a predicate |
| `.find(fn)` | Return the first matching item or `undefined` |
| `.findIndex(fn)` | Return the first matching index or −1 |
| `.findLastIndex(fn)` | Search backward and return the last matching index or −1. Used for lyrics |
| `.some(fn)`, `.every(fn)` | Check whether any or all elements satisfy the condition |
| `.slice(start, end)` | Copy part of an array, excluding the end position |
| `.splice(index, count, ...items)` | Mutate an array by removing and optionally inserting items |
| `.flatMap(fn)` | Map then flatten one nesting level. Useful when collecting songs across playlists |
| `.reduce(fn, initial)` | Fold the array into one value, such as total disk bytes |
| `.sort((a, b) => a.mtimeMs - b.mtimeMs)` | Mutate the candidate array into ascending modification time |
| `.at(-1)` | Read the last array item |
| `new Map()` | Maintain key/value data with insertion-order iteration, used by in-flight requests and caches |
| `new Set()` | Maintain unique values, used for subscribers, protection sets, and deduplication |
| `WeakMap` | Associate data with object keys without retaining those keys solely through the map |
| `WeakRef`, `.deref()` | Hold an object weakly and retrieve it if still alive. Collection timing is unpredictable |
| `Object.entries`, `Object.fromEntries` | Convert objects to key/value pairs and build objects back from pairs |
| `[a[i], a[j]] = [a[j], a[i]]` | Swap two array slots using assignment destructuring |

### TypeScript and JSX in the project

```tsx
type Theme = 'dark' | 'oled' | 'light';
type Destination = keyof typeof destinations;
type Track = Readonly<{ id?: string; title?: string }>;
const range = useRef<HTMLInputElement>(null);
```

- `type` creates a type alias. In `Theme`, each quoted value is a literal type. `|` is a union, so a value can be any one of the members.
- `interface` gives an object shape a name, for example a view's props. `extends` can incorporate fields from another interface.
- `keyof typeof destinations` is “take the type of the runtime destinations object, then take its property names as a union.” `as const` preserves literal values and gives readonly inference for the literal structure.
- `Readonly<T>` marks the top-level properties readonly for TypeScript. It is erased when compiled. `Object.freeze()` is a runtime operation. `readonly Track[]` describes an array consumers should not mutate through that reference.
- `id?: string` describes an optional property. `type | null` means `null` is deliberately part of the contract.
- `useRef<HTMLInputElement>(null)` uses a generic type argument to tell TypeScript what DOM element belongs in the ref. `.current` starts as `null` and React sets it when attaching the element.
- `node as Element` is a type assertion. `ref.current!` says the programmer expects a value and removes nullability from the type checker. Neither inserts a runtime check. `instanceof Element` does check.
- `Pick<T, 'key'>` selects fields, `Omit<T, 'key'>` excludes fields, and `Record<K, V>` gives a map-like object type with keys K and values V.
- `Pick<A, 'x'> & B` forms an intersection type. A value satisfies the selected shape and B. The same `&` character in a JavaScript bitmask expression performs a different operation.
- `ComponentProps<typeof HomeView>` extracts the props type from the component. `TrackPresentation['trackKey']` extracts the type of a named property. `typeof rows[number]` describes an element type from the row array.
- `import type` is a type-only import. A declaration file such as `Particles.d.ts` gives TypeScript the public shape of a JavaScript component. The JSX implementation still runs as JavaScript.
- **A discriminated union** is a union with a shared discriminating field. Seyn's dialog union uses `kind` values such as `queue`, `playlist` and `delete`. Checking `dialog.kind` narrows which fields may be accessed.
- **JSX** expresses React elements. `<TrackArtwork url={url} />` calls a component through React with an expression-valued prop. `<div>` denotes a DOM element. `<>` and `</>` form a fragment, grouping children without adding a wrapper element.
- `onClick={() => action(id)}` passes a callable handler. `onClick={action(id)}` calls the function during render and assigns its return value as the handler. The distinction is crucial for interactive code.
- `{showLike && <button ... />}` renders conditionally. `{...presentation}` supplies fields as props. A `key` identifies a sibling for React reconciliation.

### Terms to be able to define under pressure

| Term | One-sentence explanation |
| --- | --- |
| Dependency injection | Pass dependencies into a function or service so it can use real implementations in production and substitutes in tests |
| Closure | A function can keep using bindings from the lexical scope where it was created, such as a settings path or playback token |
| Adapter | A module that translates an external implementation into methods and shapes expected by the app |
| Invariant | A condition the design preserves, such as a superseded selection being unable to overwrite current playback |
| Async race | The result depends on completion order, even if the JavaScript callbacks execute one at a time |
| Backoff | Increase the wait before trying again when repeated attempts suggest a broader failure |
| Cooldown | A time window in which the registry skips a provider |
| Cache hit / miss | A reusable entry exists and passes policy / the work must be acquired or computed |
| Fallback | An alternate path when the preferred path cannot provide a usable result |
| Debounce | Delay a burst of calls until activity settles. Seyn's current search principally submits from Enter or a category action |
| Throttle | Limit how often work is performed over time, such as the particle frame-rate target |
| Serialization | Convert data into a form that can be saved or exchanged, such as JSON |
| Schema | Expected shape and meaning of stored or exchanged data |
| Normalization | Convert different incoming forms to a consistent representation |
| Listener cleanup | Unsubscribe to prevent stale callbacks and unnecessary memory or work after an operation or UI unmounts |
| Application state | Facts the UI and actions depend on, such as selected route, current track or likes |
| Derived state | A value calculated from existing state, such as a collection's current-track indicator |
| Big O | Describe how time or space usage grows with input size, ignoring constant factors |

## 14. Build, packaging, tests, and performance evidence

### 14.1 Development and packaging

| Item | What it does |
| --- | --- |
| `npm ci` | Installs dependencies from the lockfile in a clean, reproducible pattern |
| `npm run check` | Uses `node --check` to syntax-check the specified main, preload and renderer JS files |
| `npm run typecheck` | Runs `tsc` against the strict renderer TypeScript configuration. `noEmit` makes this a checking step |
| `npm run build:renderer` | Vite bundles the React entry and emits the renderer JS/CSS; the script syntax-checks the generated JS |
| `npm test` | Runs Node's built-in test runner |
| `npm start` | Builds the renderer through the npm lifecycle hook, then runs Electron |
| `npm run build` | Runs the renderer prebuild hook before Electron Builder constructs installable artifacts |
| `.github/workflows/ci.yml` | Runs install, tests, syntax checks, type checking, and renderer build on Ubuntu using Node 24 |

**Bundling** resolves module imports and creates build output for the browser. Vite uses library mode and emits an IIFE bundle exposing the React entry object used by the renderer. IIFE means immediately invoked function expression. The bundled output is consumed by the local Electron page. **Packaging** assembles the Electron runtime, app code, dependencies, icons and resources into a distributable application. The current package version is 1.1.0. Configuration targets AppImage and Debian packages on Linux and NSIS on Windows. Python helper files and bundled packages are listed under `extraResources`.

AppImage is a portable Linux distribution format. Debian packages integrate with the Debian/Ubuntu package system. NSIS builds a Windows installer. Distinguish configured packaging targets from artifacts you have actually built and run.

### 14.2 What the verification exercised

For this edition, npm test passed across 16 files. Running the files individually confirmed 86 passing test cases. npm run check and npm run typecheck also passed. This review did not rebuild the renderer, run the GUI smoke harnesses, test live providers or build installers.

| Test area | Behavior you can discuss |
| --- | --- |
| `playbackController.test.js` | Seek bounds, local file URL encoding, mute behavior, overlapping starts and listener cleanup, cancellation races, one direct-source retry, position restoration |
| `providerArchitecture.test.js` | Provider ordering, timeout and remaining budget, resolver API shapes, shared-work cancellation, cooldown behavior and media source validation |
| `cachePlayback.test.js` and `cacheService.test.js` | Audio signature validation, limit enforcement, temporary cleanup, and preservation of protected files |
| `metadataService.test.js` | Normalized keys, TTL, eviction, shared active work, cancellation and timeout behavior |
| `ipcHandlers.test.js` and `windowControls.test.js` | IPC result shapes, protection rules, cancellation mapping and sender checks for title-bar requests |
| `queueModel.test.js` and `playlistActions.test.js` | Data rules for queue identity/order and playlist mutation |
| `settingsService.test.js`, `validation.test.js`, `runtimeService.test.js` | Stored data defaults/merge behavior, input policy and executable selection |
| `settingsSnapshot.test.js` and `snapshotRetention.test.js` | Snapshot identity and listener/retention behavior |
| `dynamicColour.test.mjs` | Known pixel fixtures, contrast pairs, cached palettes, mode changes during extraction and stale artwork handling |
| `qa/*.cjs` | Separate Electron harnesses that exercise rendered views, actual interaction and app surfaces using fixtures or isolated profiles |

A **unit test** checks a small contract under controlled inputs. A **smoke test** checks whether a larger workflow basically works. Several tests use injected callbacks, fake audio/event objects, fake clocks or stub providers. An assertion validates an expected result. Running a live provider depends on external conditions that these controlled tests intentionally avoid.

One specific story you can prepare with [playbackController.test.js](test/playbackController.test.js) is the test that starts 100 overlapping selections and checks that old listeners get cleaned up. Walk from “each start attaches media events” to “cancellation and replacement should leave listeners only for the active attempt,” then explain how the test measures listener counts. Pick the source and test you are comfortable reading in front of an interviewer.

### 14.3 Observability and metrics

**Observability** means being able to infer what happened internally from the events the system emits. Seyn logs structured events with a `[seyn-performance]` prefix, operation, phase, timing, and request identifiers where available. Separate provider-entry and caller IDs can appear for shared metadata work. Walk through the IDs and phase names before attempting to aggregate them.

| Event or phase | What it tells you |
| --- | --- |
| Selection | Playback attempt and broad local/online source class |
| Cache lookup hit or miss | Outcome and lookup duration |
| Provider attempt, success, failure, cooldown skip | Which provider was selected and the fallback behavior |
| Python spawned, imports, client ready, network | Distinct parts of process and provider latency |
| `loadedmetadata`, `canplay`, `playing` | Progress toward browser playback. `playing` serves as an approximate startup milestone |
| `waiting`, recovered on `playing` | When buffering interrupts playback and how long recovery took |

Use `performance.now()` for elapsed durations and `Date.now()` for wall-clock timestamps or externally shared deadlines. **p50** means median. **p95** is the value at or below which roughly 95 percent of measured samples fall. Compare local, warm-cache and cold-online playback separately. A deterministic experiment could use fixed audio and a controlled local HTTP fixture, collect repeated runs, then report distributions and source type. The current guide makes no measured latency claim.

Read [package.json](package.json), [vite.config.mts](vite.config.mts), [tsconfig.renderer.json](tsconfig.renderer.json), [.github/workflows/ci.yml](.github/workflows/ci.yml), and [playback-performance.md](docs/playback-performance.md).

## 15. Interview questions with model answers

1. **Why Electron?** Seyn needs a desktop window, native directory chooser, filesystem-backed preferences and child-process tools. Electron gives those capabilities through Node in main and a web platform for UI and audio. The trade-off is carrying a desktop Chromium/Node runtime and maintaining boundaries between UI and privileged work.
2. **Why expose named preload functions?** The renderer can request individual operations with defined shapes, while main keeps filesystem and executable control. I can point to the validation at the corresponding IPC handler and trace a request end to end.
3. **Why choose JavaScript and TypeScript together?** The app started with plain JavaScript orchestration. React views were introduced incrementally. TypeScript specifies routes and component/action contracts, and runtime validation still handles values arriving from IPC, disk, or providers.
4. **Why one audio element?** Audio can keep playing while compact and expanded controls mount or unmount. Both control surfaces act on the same decoding, position, and volume state.
5. **What is the difference between the YouTube watch URL and the stream URL?** The watch URL identifies the content page and is used as an input for provider resolution. The temporary direct media URL points to audio bytes Chromium can load. A cached path points to a completed local file.
6. **What happens with no network?** Local files and valid cached audio can play without fetching the media. Online metadata or uncached provider operations can fail and show their defined error states. Artwork and lyrics may also be missing independently of audio.
7. **Why have a global deadline and provider timeouts?** The global deadline bounds preparation across sequential providers. Per-provider limits prevent one attempt consuming the entire budget. A slow provider leaves the remainder to fallback.
8. **What happens with two concurrent requests for a song?** The main process can reuse active work by key. Consumer IDs track interest. When one caller leaves, the other can continue. An independent token prevents an outdated result from updating the current view.
9. **Why shouldn't one track's unsupported format disable a provider?** It is evidence about that request's available formats. Provider health reserves cooldown for broader failures or repeated qualifying failures. That leaves other tracks able to use the provider.
10. **How do you avoid partial MP3 playback?** Providers write an application-owned temporary file, then rename it to the final cache name on success. Later lookups check size and a supported header signature.
11. **Why not store everything in a database?** The current scale and single-user design fit a settings document plus an audio cache. If the library became large or operations needed indexing, transactions or efficiently paged history, SQLite would be a reasonable alternative to evaluate.
12. **Why store both liked keys and liked songs?** Keys let views answer the membership question. Saved metadata lets Likes still render when no current search result or local view supplies the track object.
13. **Why does queue need its own ID?** Track identity is shared across UI surfaces. Queue identity addresses a particular occurrence, which matters when the same song appears twice.
14. **How do navigation and playback stay independent?** Routes are coordinated in renderer state. The audio element lives in the HTML shell outside the React root. View components subscribe to playback presentation and call the coordinator's actions.
15. **How does the app handle 10,000 tracks?** Virtualization limits mounted track rows to the viewport and overscan, with pinned focus and drag rows. The app still stores and processes the full track array and scans files synchronously. A 10,000-track claim should be benchmarked with a representative fixture.
16. **How do you synchronize lyrics?** The provider timestamps are converted to seconds. The renderer compares their starts to the position reported by the audio element and publishes a cursor update when the active line changes.
17. **What makes the colour system asynchronous?** Images may load remotely and need to decode before sampling. Palette work happens after playback starts and a request token prevents an older result from repainting the newer track.
18. **How do recommendations work?** Score YouTube Music seeds using likes, current selection and capped play counts. Mix radio batches with duplicate and artist controls. Use discovery searches for cold starts.
19. **How do you know the app starts faster?** The design gives direct playback a path that can start before full-file preparation finishes. I would quantify the effect through matched local, cached and online samples using correlated metrics. The verified test and build results show functional checks, and this review did not measure latency.
20. **Where would you improve reliability next?** Pick an actual limitation and a measurable target. For example, add deterministic media integration tests for cache hits, delayed sources and dropped connections, then compare p50/p95 preparation and `playing` times per source class.
21. **What did AI help with?** The project notes disclose Copilot and Codex assistance. Describe which parts you used them for based on your experience. Prepare two decisions or fixes you can justify yourself and show the source plus verification for each.

## 16. Practice until you can reconstruct it

### Draw these five traces from memory

1. **Local folder.** Click → preload → IPC → native picker → recursive scan → settings update → renderer collection → local `file:` URL.
2. **Online cache miss.** Click → current queue entry → controller token → IPC → cache miss → direct provider → URL validation → native audio element → playing → history and lyrics/theme follow-up.
3. **Fallback.** Resolution returns no usable direct source → same deadline → completed-file provider attempt → temporary MP3 → rename → cache protection and eviction → local-file playback.
4. **Out-of-order request.** A starts → B starts/cancels A → A returns late → generation checks reject side effects → B continues. Explain what happens when A shares a provider operation with another consumer.
5. **Like and restart.** Toggle → shared key and saved metadata → settings patch → normalize → write/rename → bootstrap reads persisted data → Likes renders directly.

### Self-test before opening the code

- Explain the difference between `ipcRenderer.invoke` and `ipcRenderer.send` in one sentence each.
- Trace which timings belong to a single provider attempt and which belong to the whole playback request.
- Give one example where `0 || fallback` and `0 ?? fallback` behave differently.
- Explain why playing a cache file does not necessarily move it to the newest position in modification-time order.
- Explain why two queue entries may share a track key and why replaying a song leaves a single history row.
- Describe what happens to focus when navigation targets a virtual row outside the currently rendered range.
- Explain which data structures are in memory, which persist, and how their keys differ.
- Point to a verification result you can honestly claim and one runtime scenario you would still verify.

### Copy this prompt into ChatGPT with the guide or a section

> I am preparing to explain Seyn in a technical interview. Teach me the attached guide in order. Start with the architecture and then trace one click from a React track row to the Chromium audio element. Whenever you show a code line, quote it and explain the keywords, punctuation, operators, field names, input, output, and state change. Explain the language concept in plain English first and then use the project's exact names. Use local, cached, direct stream, and complete-file tracks as examples. Pause after each subsystem and quiz me with one code-reading question, one “what happens if” scenario, and one trade-off question. Wait for me to answer, correct my answer with evidence from the guide, and then ask me to explain it again in interview language. Separate what the checkout implements from hypothetical improvements. After the walkthrough, run a 60-minute mock interview using the timing table and challenge unsupported claims about my contributions, tests, or performance.

To learn literally line by line, paste the relevant source file with the section. Start with [preload.js](preload.js), then [playbackController.js](src/renderer/playback/playbackController.js), [providerRegistry.js](src/main/providers/providerRegistry.js), [store.js](src/renderer/state/store.js), and [queueModel.js](src/renderer/queue/queueModel.js). Those five files let you practice small source traces before tackling the longer renderer coordinator.
