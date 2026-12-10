# Seyn interactive UI prototype

This is an isolated, dependency-free desktop UI prototype based on the approved reference image and [`DESIGN.md`](../DESIGN.md).

## Preview

From the repository root, run:

```bash
python3 -m http.server 4173
```

Then open `http://127.0.0.1:4173/prototype/` in a desktop browser. The root server is required because the prototype uses the pinned Material Color Utilities package from `node_modules`; no runtime CDN is used.

## Included

- Home discovery view.
- Now Playing centerpiece.
- Search with Songs/Videos category switching.
- Library, Playlists, Likes, History and Settings views.
- Lyrics and Queue contextual panel.
- Queue removal, clear, drag-and-drop reorder and current-track indication.
- Simulated play/pause, next, previous, seek, volume, mute, shuffle and repeat.
- Mini-player expansion into Now Playing.
- Dynamic dark, OLED black and light themes.
- Five original SVG artwork fixtures: rose, ocean, forest, amber and monochrome.
- Artwork-derived Material You-inspired colours sampled from each selected fixture.
- Reduced-motion CSS support.

## Prototype boundaries

All state is mock state in `scripts/app.js`. No production IPC, Electron APIs, providers, cache services, media playback or metadata services are connected. Playback is simulated by a timer; no audio is played. The colour engine is reusable and is intentionally isolated from that mock playback state.

Queue, shuffle, repeat-all, Play next and playlist actions are prototype interactions only. They must not be interpreted as production feature completion.

Artwork files are original SVG illustrations created for this prototype and do not depend on external image hosts.

## Files

```text
prototype/
├── index.html
├── README.md
├── assets/
│   ├── amber.svg
│   ├── forest.svg
│   ├── mono.svg
│   ├── ocean.svg
│   └── rose.svg
├── scripts/
│   └── app.js
└── styles/
    └── app.css
```
