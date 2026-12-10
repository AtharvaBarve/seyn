# Dynamic colour engine

Phase H.4.1 implements artwork-derived Material You-inspired colours for the isolated prototype. Production playback, providers, cache services, and the production renderer are unchanged.

## Dependency decision

The pinned dependency is `@material/material-color-utilities@0.4.0`. The package is published by Material Foundation under Apache-2.0, has no runtime dependencies, and publishes native ESM with TypeScript declarations. The package is approximately 1.4 MiB installed; its JavaScript files total about 330 KiB before browser loading or any future bundling.

The package's top-level barrel currently contains extensionless internal imports in some scheme modules. Native Node 20 and browser module loading reject those imports. The prototype therefore imports the official package's explicit `.js` submodules that have a valid native module graph (`Hct`, `QuantizerCelebi`, `Score`, `Scheme`, `Contrast`, and color utilities). No CDN, framework, or bundler was added. The root static server is required so those pinned files can be loaded from `node_modules` by the prototype.

## Pipeline

1. `artworkSampler.js` loads local/Same-Origin/CORS-permitted artwork, caches image loads, draws to a 64×64 canvas, ignores transparent pixels, and fails safely.
2. `colourEngine.js` converts visible pixels to ARGB, quantizes with Material Color Utilities' Celebi quantizer, ranks seeds with Material's `Score`, then generates HCT-derived tonal roles using Material `Scheme`/`CorePalette`.
3. `colourContrast.js` validates the generated roles and selects accessible on-colours.
4. `themeController.js` applies only accent roles and restrained glow variables to the document. Surfaces remain neutral; dark, OLED, light, and fallback modes are supported.

The controller increments a request token so an obsolete artwork result cannot overwrite a newer track. The engine uses a bounded 64-entry in-memory cache keyed by the artwork source identity.

## Production integration requirements

Production integration should provide a controlled browser/image loading boundary for artwork URLs, preserve the existing Electron CSP and preload boundary, and decide whether to add a small production bundling step or use the same explicit submodule imports. Palette extraction should remain off the playback-critical path and should not persist image bytes, URLs, or palettes.
