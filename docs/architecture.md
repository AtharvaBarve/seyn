# Seyn architecture

Seyn is an Electron application with three explicit boundaries.

```text
Renderer UI  ->  preload API  ->  main-process IPC  ->  services/adapters
     ^                                                   |
     +---------------- local state and events -----------+
```

## Boundaries

- `main.js` owns application lifecycle and window creation.
- `preload.js` exposes a small, explicit capability API.
- `src/main/ipc/` validates IPC input and maps requests to services.
- `src/main/services/` owns filesystem, cache, library, profile and media operations.
- `src/main/providers/` owns playback provider adapters, selection and source validation.
- `src/shared/` contains validation and data rules shared by processes.

## Renderer

- `renderer.js` assembles the store, controllers, React props and startup sequence.
- `src/renderer/react/` contains the shell and React feature views, with independent external-store subscriptions.
- `src/renderer/state/` owns state publication, view projections and snapshot subscriptions.
- `src/renderer/library/` loads and retries the local library and handles folder selection.
- `src/renderer/search/`, `metadata/`, `lyrics/`, `history/` and `navigation/` coordinate their respective feature requests and state transitions.
- `src/renderer/presentation/` owns track formatting, artwork and icons.
- `src/renderer/playback/`, `queue/`, `playlists/` and `settings/` own their feature actions and models.
- `src/renderer/styles/` and `theme/` contain the production styles and dynamic colour engine. The design prototype imports the shared base styles and theme modules.

Startup restores preferences, initializes playback and mounts the React shell before loading the library, recommendations and cache information. Library loading failures are displayed in the Library view with a retry action.

## Media operations

`youtubeService.js` composes the media services behind the existing IPC API. `youtubeMetadataService.js` owns YouTube search, radio and lyrics subprocesses and their cancellation. `metadataService.js` handles metadata caching and request deduplication. `playbackPreparationService.js` owns cache lookup, playback source resolution, preparation, artwork download and in-flight cancellation using the provider registry.

## Persistence

The live profile is stored in `seyn.sqlite` under Electron's user data directory. `profileService.js` owns schema initialization, migration from legacy JSON settings, transactional preference and collection updates, and compatibility snapshots. `settingsService.js` writes JSON snapshots atomically using a temporary file followed by a rename. Settings are normalized by `src/shared/validation.js`. Future schema changes should use versioned migrations.

## Verification

Run `npm test`, `npm run check`, `npm run typecheck` and `npm run build:renderer`. Use `npm run build:renderer:debug` to generate renderer source maps. CI runs an Electron startup recovery smoke test with a temporary profile and simulated library requests.
