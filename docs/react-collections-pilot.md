# Phase M.2.2 collection pilot

## Implementation

The shared store retains a projection strongly while it has subscribers. Its inactive cache uses a weak reference so old values stay referentially stable while a reader holds them, and the projection itself cannot keep a deleted collection alive. Published snapshots are frozen at the top level, and playlist mutations still replace changed arrays and records without modifying previously published data.

The earlier Electron retention probe declared a top-level `const` for the deleted playlist. A controlled replay verified that the binding survived between script evaluations. With the baseline build, refreshing the snapshot freed the obsolete array and a separately scoped playlist, while the global binding kept its playlist alive. With the corrected build and scoped probes, the old array and both deleted playlists cleared without refreshing the projection.

The detail projection reads the selected playlist and its relevant current/liked flags. The overview reads the collection list. `TrackCollection` provides stable occurrence keys, memoized rows, optional row actions and one delegated activation handler for native buttons. `TrackArtwork`, `EmptyState` and the existing icon paths preserve the rendered design. Track actions stay in the shell and use the full collection for playback. The CSS and the legacy Settings and Playlists rollback remain in place. Other routes use their existing renderers.

## Reusable boundary

Future Library, History, Likes, Search and Queue views can supply an ordered track sequence and their own actions to the collection surface. The production list renders all rows. The tested windowing alternatives live in disposable copies. Playback and persistence use canonical order independently of whichever portion of the list is mounted.

## Performance

Measurements reuse the prior Electron harness and local artwork fixtures. Each condition is sampled with a fresh process and profile. The row counter observes calls to the artwork resolver in the row render body. At 1,000 tracks the unrelated-like action went from 999 row renders to zero. A relevant like and artwork update now render one row, and a track switch renders two. Position updates render zero. An adjacent reorder updates two rows, while a head removal still updates the shifted positions. Working set includes the renderer's native allocations. It is separate from live JavaScript heap.

The full-list table compares frozen M.2 with M.2.2. Values are medians from two fresh processes per variant and size, except where the CSV records a single completed observation. Entry and edits are click to DOM change. Warm entry is reopening a detail from the overview. The CSV also records Home-to-detail remounts, mounted elements and post-exit memory.

| Tracks | Cold detail ms | Warm detail ms | Reorder ms | Remove first ms | Scroll-frame p95 ms | Open JS MiB | Open RSS MiB |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 | 76 → 58 | 43 → 53 | 18 → 12 | 18 → 27 | 27.8 → 27.8 | 2.5 → 2.5 | 143.9 → 144.2 |
| 1,000 | 374 → 454 | 225 → 246 | 82 → 34 | 124 → 132 | 45.2 → 41.6 | 6.6 → 6.7 | 256.9 → 255.0 |
| 5,000 | 1,392 → 1,564 | 863 → 1,137 | 227 → 121 | 296 → 380 | 145.8 → 107.6 | 24.8 → 25.0 | 697.1 → 707.6 |

At 5,000 tracks, idle Home memory after GC was **3.4 → 3.5 MiB JS** and **161.2 → 153.4 MiB RSS**. The DOM count after leaving was **401 → 401**, while the full detail retained **115,015** connected elements when open. Memoization improves work on updates to mounted rows. The full mount remains costly, and removing the first row updates the shifted positional controls.

| 5,000 tracks | Optimized full list | Fixed viewport | TanStack viewport |
|---|---:|---:|---:|
| Cold detail ms | 1,564 | 67 | 92 |
| Warm detail ms | 1,137 | 35 | 42 |
| Scroll-frame p95 ms | 107.6 | 34.7 | 41.6 |
| Mounted rows | 5,000 | 14 | 14 |
| Connected elements | 115,015 | 351 | 351 |
| Collected open JS MiB | 25.0 | 4.0 | 4.5 |
| Collected open RSS MiB | 707.6 | 130.1 | 135.1 |
| Idle Home JS MiB | 3.5 | 3.6 | 3.8 |
| Idle Home RSS MiB | 153.4 | 133.8 | 133.4 |

## Viewport experiment

The fixed and TanStack Virtual 3.13.18 builds ran in disposable app copies with local dependencies. Both supported keyboard jumps to offscreen rows, restoration of move/remove focus, current-track highlighting on remount, and an immediate 5,000-entry queue when playing a far-away row. The desktop and 740 px compact probes measured 58 px rows with a 61 px pitch. Chromium's accessibility tree exposed the list and items, with position and full collection size on the mounted items.

Both prototypes reordered across viewport ranges with scripted drag events and edge scrolling. TanStack could keep the source row mounted through the same scroll with a custom range extractor. The minimal fixed implementation recycled that row. Before releasing windowing, validate genuine pointer drag and continuous autoscroll, Tab traversal through offscreen row controls, variable row heights under zoom or expanded content, and announcements with a real screen reader. Prefer TanStack for that next pilot because range pinning and row measurement are built in.

## Verification

- All 15 Node test files passed, including the store identity and GC regressions. Syntax checks, TypeScript, the production renderer and the unpacked Linux build also passed.
- The Electron Playlists smoke passed the lifecycle, adding from Library, duplicate handling, native keyboard activation, scripted drag, artwork enrichment, continuing playback, queue order, fallback and injected React failure. A separate process reopened the saved profile. The existing Electron application smoke passed.
- Visual captures were compared in dark, OLED and light at desktop and compact sizes. The captured pointer hover styles differed, while row geometry, artwork, typography and control layout matched.
- The packed Linux archive includes the production collection bundle and excludes the experimental viewport files and packages.

## Files changed in this phase

- `src/renderer/state/store.js` and `renderer.js` for snapshot lifetime and selection
- `src/renderer/react/collection/TrackCollection.tsx` and `src/renderer/react/PlaylistsView.tsx` for the shared collection surface
- `test/snapshotRetention.test.js` and `qa/playlists-smoke.cjs` for GC, remounting and row update coverage
- `docs/react-collections-pilot.md` for results

The ignored `out/react-collections/` directory contains the measurements, prototype sources and interaction reports. The project manifest and lockfile gained no dependencies in this phase.
