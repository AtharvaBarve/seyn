# React Settings pilot

## Vanilla baseline

Captured on Linux before changing the production renderer. The Electron QA harness uses a fresh profile and three generated local MP3s. It replaces the folder picker result and startup recommendation response with fixtures while exercising the application’s IPC, persistence, and audio element. Startup is process launch to the first Home view. Route-entry timing is click to Settings DOM insertion. Memory is working-set size after 24 route visits. Seek timing is input to the native audio element’s `seeked` event.

The baseline screenshots and machine-readable results are under `out/react-migration/baseline/`. The baseline preserved the same audio element, source, and uninterrupted playback across repeated navigation, with no extra metadata requests. The Settings pilot uses the same checks and fixtures.

### Existing behavior

- Theme changes apply immediately and persist the selected mode. Volume updates the audio element and stores its numeric value.
- Repeat-one persists as `autoReplay`. Repeat-all is a session mode. Lyric synchronization persists as `syncLyrics`.
- Choosing a music folder saves the path and replaces the in-memory library with the scan results. Canceling currently returns an empty array, clears the in-memory library, and retains the saved path. The pilot preserves this existing bug pending a separate fix.
- Clear cache protects the existing application-owned set and refreshes the count. Clear history resets the history list and keeps play counts.
- The main process merges supported settings patches into the existing file and writes through a temporary file. The renderer applies changes optimistically.

## Implementation

The original `index.html` and its CSP are the Electron entry. The route coordinator gives `#legacyView` and `#reactView` exclusive ownership of their descendants. Settings mounts one React root and unmounts it on departure. The HTML audio element, playback controller, queue, metadata controller, theme controller, window IPC, and global shortcuts remain owned by the shell.

Both Settings views use `src/renderer/settings/settingsActions.js`. The store retains the canonical mutable state for the existing controllers. React reads a frozen projection of six Settings values through `useSyncExternalStore`. Snapshot identity and notifications change only when one of those values changes. Unmounting removes the listener. Persistence still uses the original preload methods and schema.

`setSettingsView('legacy')` switches the current route back in the live renderer. `setSettingsView('react')` retries the React route. An absent bundle uses the legacy view. A synchronous mounting exception or an uncaught React render error selects the legacy view and logs the failure. These switches are session-local.

The six exact build dependencies are React and React DOM 19.3.1, Vite 8.4.2, TypeScript 5.9.3, and the corresponding React and React DOM type packages at 19.3.3 and 19.3.0. Vite builds one self-contained production IIFE and includes the bundled dependency notices. CI checks the new TSX files and builds the renderer with Node 24. The generated directory is ignored by Git and included in the app archive.

## Performance and visual comparison

Three paired Linux runs used the same fixture library, viewport, and test flow. Each started with a fresh profile. The reported times and working-set sizes are medians. Startup and audio timings varied across this workstation’s runs. The differences in those timings do not establish a speedup or a regression.

| Measure | Vanilla | React |
|---|---:|---:|
| Process start to Home | 2,035 ms | 2,347 ms |
| First Settings entry | 6.1 ms | 35.0 ms |
| Warm Settings entry | 2.1 ms | 3.2 ms |
| Local play click to native `playing` | 250.9 ms | 188.7 ms |
| Seek to native `seeked` | 6.1 ms | 5.2 ms |
| Renderer working set after 24 route visits | 121.9 MiB | 124.5 MiB |
| Browser working set | 234.6 MiB | 233.8 MiB |
| GPU working set | 148.4 MiB | 148.2 MiB |

The dark, OLED, and light screenshots match pixel for pixel at 1280 × 900. At 820 × 680, the differences were confined to the live player bar. Raw screenshots and per-run data are in `out/react-migration/baseline-[1-3]/` and `out/react-migration/react-[1-3]/`. The unmodified first baseline run is preserved under `out/react-migration/baseline/`.

## Test commands

Use three generated MP3 fixtures. Name one with a literal `#` for the path-encoding regression.

```sh
npm test
npm run check
npm run typecheck
npm run build:renderer
node_modules/.bin/electron qa/electron-smoke.cjs /path/to/fixtures
node_modules/.bin/electron qa/settings-smoke.cjs /path/to/fixtures out/react-migration/react react
npm run build -- --linux -c.directories.output=out/react-migration/linux
node qa/settings-packaged-smoke.cjs /path/to/linux-executable /path/to/fixtures
```

The packaged smoke test uses Node 24 and a loopback debugger port on the isolated profile to drive the installed UI. The AppImage is launched through its extraction mode, and the Debian payload can be extracted without system installation.

## Linux package results

The x64 AppImage and deb were built fresh. The unpacked AppImage payload and extracted deb have identical application archives. The archive contains the React bundle and bundled third-party license texts, the original styles and entry page, and the dynamic colour module graph. Python scripts and the Python runtime are external resources. Timestamped player scripts, previous build output, and QA files are excluded.

The AppImage passed with the custom title bar, including its maximize toggle. The extracted deb passed with the native title bar. Both packaged runs used the local HTML entry and passed Settings persistence, artwork-derived colour, compact-panel behavior, and playback continuity. The tests confirmed that Node globals were unavailable and the CSP blocked inline scripts. This host rejected the packaged Chromium OS sandbox before startup, so these isolated package smoke runs used `--no-sandbox` on the command line. The packages retain the original production security settings and launch code. Default sandboxed packaged launch on this host and Windows packaging/runtime remain unverified.

## Files changed

| Area | Files |
|---|---|
| Shell and styling | `index.html`, `renderer.js`, `src/renderer/styles/style.css` |
| State and Settings actions | `src/renderer/state/store.js`, `src/renderer/settings/settingsActions.js` |
| React Settings | `src/renderer/react/entry.tsx`, `src/renderer/react/SettingsView.tsx`, `src/renderer/react/contracts.ts` |
| Build, dependencies, and CI | `vite.config.mts`, `tsconfig.renderer.json`, `package.json`, `package-lock.json`, `.gitignore`, `.github/workflows/ci.yml` |
| Verification and report | `test/settingsSnapshot.test.js`, `qa/electron-smoke.cjs`, `qa/settings-smoke.cjs`, `qa/settings-packaged-smoke.cjs`, `docs/react-settings-pilot.md` |

## Phase M.2 recommendation

Reuse the route ownership and rollback mechanism for Playlists. Extract the playlist write paths first, including add-from-other-views and track-ready artwork updates. Keep a single shared dialog implementation through the pilot. Use persistence, collection playback order, and keyboard focus restoration as the parity checks before switching that route on.
