# Seyn architecture

Seyn is an Electron application with three explicit boundaries:

```text
Renderer UI  ->  preload API  ->  main-process IPC  ->  services/adapters
     ^                                                   |
     +---------------- local state and events -----------+
```

## Boundaries

- `main.js` owns application lifecycle and window creation only.
- `preload.js` exposes a small, explicit capability API.
- `src/main/ipc/` validates IPC input and maps requests to services.
- `src/main/services/` owns filesystem, cache, library, and media operations.
- `src/shared/` contains validation and data rules shared by processes.
- `renderer.js` currently owns the UI; it is being migrated toward feature modules.

## Data flow

1. The renderer sends a narrow request through `window.electronAPI`.
2. The IPC layer validates and normalizes the request.
3. A main-process service performs the privileged operation.
4. The service returns normalized data or a safe failure value.
5. The renderer updates its state and renders the result.

## Persistence

Settings are versioned and normalized by `src/shared/validation.js`. Writes use a temporary file followed by an atomic rename. Future schema changes should be implemented as migrations instead of spreading compatibility logic through the renderer.

## Migration plan

The renderer should be split incrementally into:

- `playbackController.js`
- `libraryView.js`
- `playlistView.js`
- `lyricsView.js`
- `settingsView.js`
- `store.js`

Each module should receive dependencies instead of reaching into unrelated global state. The current global renderer remains temporarily supported while these modules are extracted.
