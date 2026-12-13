import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import { createColourEngine, extractPaletteFromPixels, FALLBACK_SEED } from '../prototype/scripts/colourEngine.js';
import { contrastRatio, passesContrast } from '../prototype/scripts/colourContrast.js';
import { createThemeController } from '../prototype/scripts/themeController.js';
import { sampleArtwork, clearArtworkImageCache } from '../prototype/scripts/artworkSampler.js';

test('mode applies before artwork and persists when mode is omitted', async () => {
  const document = { documentElement: { dataset: {}, style: { setProperty() {} } } };
  const engine = createColourEngine({ sampler: async () => ({ pixels: solidPixels(30, 80, 130) }) });
  const controller = createThemeController({ document, engine });
  controller.applyMode('light');
  assert.equal(document.documentElement.dataset.theme, 'light');
  await controller.applyArtwork('first');
  assert.equal(document.documentElement.dataset.theme, 'light');
});

test('a pending extraction uses the latest mode with the new palette', async () => {
  const engine = createColourEngine({ sampler: async () => ({ pixels: solidPixels(30, 80, 130) }) });
  const applied = [];
  const controller = createThemeController({ engine, apply: (_, palette, mode) => applied.push({ palette, mode }) });
  const pending = controller.applyArtwork('first', 'dark');
  controller.applyMode('oled');
  const result = await pending;
  assert.deepEqual(applied.at(-1), { palette: result.palette, mode: 'oled' });
});

test('sampler shares concurrent loads and releases decoded images after sampling', async (t) => {
  t.after(clearArtworkImageCache);
  let loads = 0;
  const options = {
    imageFactory: () => ({ set src(value) { loads++; queueMicrotask(() => this.onload()); } }),
    canvasFactory: () => ({ getContext: () => ({
      clearRect() {}, drawImage() {}, getImageData: () => ({ data: solidPixels(10, 20, 30) }),
    }) }),
  };
  const sample = () => sampleArtwork('shared', options);
  await Promise.all([sample(), sample()]);
  assert.equal(loads, 1);
  await sample();
  assert.equal(loads, 2);
});

function solidPixels(r, g, b, count = 64) {
  const pixels = new Uint8ClampedArray(count * 4);
  for (let index = 0; index < pixels.length; index += 4) {
    pixels[index] = r;
    pixels[index + 1] = g;
    pixels[index + 2] = b;
    pixels[index + 3] = 255;
  }
  return pixels;
}

test('known artwork pixel fixtures produce distinct Material-derived seeds', () => {
  const fixtures = [
    extractPaletteFromPixels(solidPixels(220, 65, 130)),
    extractPaletteFromPixels(solidPixels(35, 135, 180)),
    extractPaletteFromPixels(solidPixels(70, 145, 82)),
    extractPaletteFromPixels(solidPixels(225, 155, 45)),
    extractPaletteFromPixels(solidPixels(135, 135, 135)),
  ];
  assert.equal(new Set(fixtures.map((palette) => palette.seed)).size, 5);
  assert.ok(fixtures.every((palette) => palette.primary.startsWith('#')));
});

test('dark and light schemes use accessible on-colours', () => {
  const palette = extractPaletteFromPixels(solidPixels(245, 30, 120));
  assert.ok(palette.contrast.dark.valid);
  assert.ok(palette.contrast.light.valid);
  assert.ok(passesContrast(palette.dark.onPrimary, palette.dark.primary));
  assert.ok(contrastRatio(palette.light.onPrimary, palette.light.primary) >= 4.5);
});

test('transparent and low-saturation artwork use the deterministic fallback', () => {
  const transparent = extractPaletteFromPixels(new Uint8ClampedArray(64 * 4));
  const monochrome = extractPaletteFromPixels(solidPixels(120, 120, 120));
  assert.equal(transparent.seed, FALLBACK_SEED);
  assert.equal(monochrome.seed, FALLBACK_SEED);
  assert.equal(transparent.fallback, true);
});

test('artwork cache is bounded and warm requests reuse the same palette', async () => {
  let samples = 0;
  const engine = createColourEngine({ maxEntries: 2, sampler: async (source) => {
    samples += 1;
    return { pixels: solidPixels(source === 'a' ? 220 : 30, 80, 130), width: 64, height: 64 };
  } });
  const first = await engine.extractArtwork('a');
  const warm = await engine.extractArtwork('a');
  await engine.extractArtwork('b');
  await engine.extractArtwork('c');
  assert.equal(first.palette.seed, warm.palette.seed);
  assert.equal(samples, 3);
  assert.equal(engine.cache.size, 2);
  assert.equal(engine.get('a'), undefined);
});

test('invalid artwork resolves to fallback without throwing', async () => {
  const engine = createColourEngine({ sampler: async () => { throw new Error('cors'); } });
  const result = await engine.extractArtwork('blocked-image');
  assert.equal(result.fallback, true);
  assert.equal(result.palette.seed, FALLBACK_SEED);
});

test('theme controller ignores stale artwork results', async () => {
  const applied = [];
  const document = { documentElement: { dataset: {}, style: { setProperty() {} } } };
  const engine = createColourEngine({ sampler: (source) => new Promise((resolve) => setTimeout(() => resolve({ pixels: solidPixels(source === 'slow' ? 220 : 30, 80, 130) }), source === 'slow' ? 20 : 1)) });
  const controller = createThemeController({ document, engine, apply: (_, palette) => applied.push(palette.seed) });
  const slow = controller.applyArtwork('slow');
  const fast = controller.applyArtwork('fast');
  const [slowResult, fastResult] = await Promise.all([slow, fast]);
  assert.equal(slowResult.stale, true);
  assert.equal(slowResult.applied, false);
  assert.equal(fastResult.applied, true);
  assert.equal(applied.length, 1);
});

test('theme switching and transport icon directions remain correct', async () => {
  const html = await fs.readFile(new URL('../prototype/scripts/app.js', import.meta.url), 'utf8');
  assert.match(html, /previous: '<path d="M6 5v14M10 12l9-7v14l-9-7Z"\/>/);
  assert.match(html, /next: '<path d="M18 5v14M14 12 5 5v14l9-7Z"\/>/);
  const document = { documentElement: { dataset: {}, style: { values: {}, setProperty(name, value) { this.values[name] = value; } } } };
  const engine = createColourEngine({ sampler: async () => ({ pixels: solidPixels(220, 65, 130) }) });
  const controller = createThemeController({ document, engine });
  await controller.applyArtwork('art', 'dark');
  const darkPrimary = document.documentElement.style.values['--primary'];
  controller.applyMode('light');
  assert.notEqual(document.documentElement.style.values['--primary'], darkPrimary);
  assert.equal(document.documentElement.dataset.theme, 'light');
});
