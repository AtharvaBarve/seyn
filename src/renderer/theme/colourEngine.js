import { CorePalette } from '../../../node_modules/@material/material-color-utilities/palettes/core_palette.js';
import { Hct } from '../../../node_modules/@material/material-color-utilities/hct/hct.js';
import { QuantizerCelebi } from '../../../node_modules/@material/material-color-utilities/quantize/quantizer_celebi.js';
import { Score } from '../../../node_modules/@material/material-color-utilities/score/score.js';
import { Scheme } from '../../../node_modules/@material/material-color-utilities/scheme/scheme.js';
import { argbFromRgb } from '../../../node_modules/@material/material-color-utilities/utils/color_utils.js';
import { hexFromArgb } from '../../../node_modules/@material/material-color-utilities/utils/string_utils.js';
import { accessibleOnColor, contrastRatio, validateThemeContrast } from './colourContrast.js';
import { sampleArtwork, artworkIdentity } from './artworkSampler.js';

export const FALLBACK_SEED = '#9a7fa8';
export const FALLBACK_PALETTE = Object.freeze({
  primary: '#e9a6c8', onPrimary: '#321b2a', primaryContainer: '#543649', onPrimaryContainer: '#ffd9e9',
  secondary: '#c9b9d7', glow: 'rgba(130,92,140,.23)', glow2: 'rgba(130,92,140,.38)',
  source: FALLBACK_SEED, seed: FALLBACK_SEED, fallback: true,
});

function argbPixels(rgba) {
  const pixels = [];
  for (let index = 0; index + 3 < rgba.length; index += 4) {
    if (rgba[index + 3] <= 8) continue;
    pixels.push(argbFromRgb(rgba[index], rgba[index + 1], rgba[index + 2]));
  }
  return pixels;
}

function rgba(hex, alpha) {
  const value = hex.slice(1);
  const red = parseInt(value.slice(0, 2), 16);
  const green = parseInt(value.slice(2, 4), 16);
  const blue = parseInt(value.slice(4, 6), 16);
  return `rgba(${red},${green},${blue},${alpha})`;
}

function paletteFromSeed(seed, { fallback = false } = {}) {
  const argb = seed;
  const dark = Scheme.darkContent(argb);
  const light = Scheme.lightContent(argb);
  const source = hexFromArgb(argb);
  const primary = { dark: hexFromArgb(dark.primary), light: hexFromArgb(light.primary) };
  const primaryContainer = { dark: hexFromArgb(dark.primaryContainer), light: hexFromArgb(light.primaryContainer) };
  const onPrimary = { dark: accessibleOnColor(primary.dark), light: accessibleOnColor(primary.light) };
  const onPrimaryContainer = { dark: accessibleOnColor(primaryContainer.dark), light: accessibleOnColor(primaryContainer.light) };
  const hct = Hct.fromInt(argb);
  const neutral = CorePalette.contentOf(argb).n1.tone(50);
  const neutralHex = hexFromArgb(neutral);
  const palette = {
    primary: primary.dark,
    onPrimary: onPrimary.dark,
    primaryContainer: primaryContainer.dark,
    onPrimaryContainer: onPrimaryContainer.dark,
    secondary: hexFromArgb(dark.secondary),
    glow: rgba(source, 0.23),
    glow2: rgba(source, 0.36),
    source,
    seed: source,
    hue: Number(hct.hue.toFixed(2)),
    chroma: Number(hct.chroma.toFixed(2)),
    tone: Number(hct.tone.toFixed(2)),
    dark: { primary: primary.dark, onPrimary: onPrimary.dark, primaryContainer: primaryContainer.dark, onPrimaryContainer: onPrimaryContainer.dark, secondary: hexFromArgb(dark.secondary) },
    light: { primary: primary.light, onPrimary: onPrimary.light, primaryContainer: primaryContainer.light, onPrimaryContainer: onPrimaryContainer.light, secondary: hexFromArgb(light.secondary) },
    neutralHex,
    fallback,
  };
  palette.contrast = { dark: validateThemeContrast({ ...palette, background: '#08080b', surface: '#14141a', text: '#f4eef4', secondaryText: '#c4bdc6', selectedText: palette.onPrimaryContainer, selectedBackground: palette.primaryContainer, focus: palette.primary }), light: validateThemeContrast({ ...palette, background: '#f1eef2', surface: '#faf8fb', text: '#211d22', secondaryText: '#5c555e', selectedText: palette.light.onPrimaryContainer, selectedBackground: palette.light.primaryContainer, focus: palette.light.primary }) };
  return palette;
}

export function extractPaletteFromPixels(rgbaPixels, { fallbackSeed = FALLBACK_SEED } = {}) {
  const pixels = argbPixels(rgbaPixels);
  if (!pixels.length) return paletteFromSeed(parseSeed(fallbackSeed), { fallback: true });
  const quantized = QuantizerCelebi.quantize(pixels, 128);
  const ranked = Score.score(quantized, { desired: 4, fallbackColorARGB: parseSeed(fallbackSeed), filter: true });
  return paletteFromSeed(ranked[0] || parseSeed(fallbackSeed), { fallback: !ranked.length });
}

function parseSeed(hex) {
  const value = hex.replace('#', '').padStart(6, '0').slice(-6);
  return (0xff000000 | parseInt(value, 16)) >>> 0;
}

export function createColourEngine({ maxEntries = 64, fallbackSeed = FALLBACK_SEED, sampler = sampleArtwork } = {}) {
  const cache = new Map();
  const fallback = () => paletteFromSeed(parseSeed(fallbackSeed), { fallback: true });
  const remember = (key, palette) => {
    if (!key) return palette;
    cache.delete(key);
    cache.set(key, palette);
    while (cache.size > Math.max(1, maxEntries)) cache.delete(cache.keys().next().value);
    return palette;
  };
  return {
    maxEntries,
    cache,
    clear() { cache.clear(); },
    get(key) { return cache.get(key); },
    extractPixels(pixels, key = '') {
      if (key && cache.has(key)) return cache.get(key);
      return remember(key, extractPaletteFromPixels(pixels, { fallbackSeed }));
    },
    async extractArtwork(source) {
      const key = artworkIdentity(source);
      if (key && cache.has(key)) return { key, palette: cache.get(key), cached: true };
      try {
        const sampled = await sampler(source, { size: 64 });
        return { key, palette: remember(key, extractPaletteFromPixels(sampled.pixels, { fallbackSeed })), cached: false, sampled };
      } catch (error) {
        return { key, palette: remember(key, fallback()), cached: false, fallback: true, error };
      }
    },
  };
}

export { contrastRatio };
