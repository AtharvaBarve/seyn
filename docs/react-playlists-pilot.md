# React Playlists pilot

## Baseline audit

The overview and detail were rendered from `state.playlists` and `selectedPlaylistId`. Dialogs already live outside the route mount. Create, add, delete, remove and the move buttons wrote through the settings IPC, with playlist order persisted as the order of `songs`. Add-to-playlist also runs from legacy track rows. Track-ready artwork enrichment read and replaced the playlist collection. Playlist playback derived the active ordered collection from the current route; likes and playback status were read separately by the track rows.

The baseline uses native keyboard activation of Move up and Move down. Only the queue had drag-and-drop. This phase adds playlist drag-and-drop alongside the requested keyboard parity, using the same reorder action for both. Existing dialogs, selectors, track identity and on-disk formats are the reference.

## Implementation

Playlists overview and detail share the React host with Settings. The legacy host remains available for either route. `setPlaylistsView('legacy')` switches just Playlists for the current window. An absent bundle or a React failure selects the legacy route. The native dialogs remain outside both view hosts, and keyboard focus is restored after edits, back navigation, and deletion.

Both routes use the same playlist actions for selection, creation, adding, deletion, removing, reordering, and saved artwork. These actions publish copy-on-write arrays into the existing store. The view subscribes to a cached projection of playlist data, selection, likes, and track status. Playback position stays outside that projection. There is no persisted selection or state migration.

Artwork results use the active playback callback and merge only artwork fields into the latest collection. An edit made during playback preparation keeps its order, membership and track identity. Playlist playback passes the ordered tracks to the existing playback controller and queue. No new dependencies were needed.

## Visual comparison

The comparison sheets under `out/react-playlists/` show before on the left and after on the right, with overview above detail. They cover dark, OLED and light at 1280 × 900 and 820 × 680. The detail screenshots matched pixel for pixel. Each overview comparison differed only in a 7 × 7 text patch. Original captures are under `baseline/` and `react/`.

## Performance

One paired Linux run used seeded collections and three warm detail entries per size. Times measure click to the requested DOM change. Memory is the renderer working set after repeated visits, before the measured edit, and can include memory retained by Chromium’s allocator. These samples do not establish a memory leak or a general performance budget.

| Tracks | First detail, legacy → React | Warm detail median | Reorder | Remove | Renderer RSS |
|---:|---:|---:|---:|---:|---:|
| 0 | 1.6 → 8.5 ms | 1.3 → 5.1 ms | — | — | 128.1 → 129.8 MiB |
| 10 | 7.9 → 19.5 ms | 3.7 → 9.4 ms | 36.9 → 10.7 ms | 32.8 → 15.5 ms | 137.5 → 137.1 MiB |
| 100 | 29.1 → 33.8 ms | 18.6 → 29.4 ms | 76.4 → 12.4 ms | 113.4 → 27.4 ms | 175.5 → 194.3 MiB |
| 1,000 | 124.4 → 186.5 ms | 115.0 → 172.6 ms | 486.0 → 47.6 ms | 613.7 → 101.8 ms | 393.3 → 591.5 MiB |

Overview first entry was 2.3 → 19.9 ms, with a warm median of 1.6 → 3.4 ms over five visits. The Playlists hook made zero snapshot reads during the sampled steady-playback interval, retained zero subscriptions when unmounted, and returned to exactly one on each remount. The route regression also checked the persistent audio node, source, position, and pause count. Virtualization was deferred since the largest-list edit improved and the current UI keeps native focus and drag interactions across the full list. The 1,000-track entry and RSS increase are the remaining performance trade-offs.

## Verification and packaging

- The Node regression suite, syntax and TypeScript checks, Vite production build, existing Electron regression smoke, paired Playlists smoke, and a separate profile reopen passed.
- The Playlists smoke covers creation and deletion, adding from Library, duplicate prevention, removing and reordering tracks, focus after a move, keyboard activation, drag/drop events dispatched in Electron, artwork updates, liked/current indicators, queue order, persistence, live fallback and an injected React failure.
- Fresh x64 AppImage and deb archives contained the same application ASAR. It includes the React bundle, playlist actions, dynamic colour modules and stylesheet. Python resources ship outside the archive. Scratch player scripts, previous artifacts and QA sources are excluded.
- The extracted deb was tested without a dev server and without sandbox-disabling flags. The temporary test staging directory used the installed root-owned, setuid Electron helper after verifying that its bytes matched the packaged helper. No package files, production security preferences, or host security policies were changed for that test. The AppImage payload was inspected. Direct AppImage launch and Windows verification were outside this run.

## Changed files

- Shell and build check — `renderer.js`, `index.html`, `package.json`
- Shared playlist state and React UI — `src/renderer/playlists/playlistActions.js`, `src/renderer/react/PlaylistsView.tsx`, `src/renderer/react/entry.tsx`
- Verification — `test/playlistActions.test.js`, `qa/playlists-smoke.cjs`, `qa/settings-packaged-smoke.cjs`
- Report — `docs/react-playlists-pilot.md`
