export function applyTheme(document, palette, mode = 'dark') {
  const root = document.documentElement;
  const light = mode === 'light';
  const selected = light ? palette.light : palette.dark;
  root.dataset.theme = mode;
  const values = {
    '--primary': selected.primary,
    '--on-primary': selected.onPrimary,
    '--primary-container': selected.primaryContainer,
    '--on-primary-container': selected.onPrimaryContainer,
    '--secondary': selected.secondary,
    '--selected': `color-mix(in srgb, ${selected.primaryContainer} 78%, transparent)`,
    '--accent': selected.primary,
    '--glow': palette.glow,
    '--glow-2': palette.glow2,
    '--artwork-source': palette.source,
    '--theme-transition': '320ms',
  };
  Object.entries(values).forEach(([name, value]) => root.style.setProperty(name, value));
  return selected;
}

export function createThemeController({ document, engine, apply = applyTheme } = {}) {
  let requestToken = 0;
  let currentPalette;
  let currentMode = 'dark';
  return {
    get palette() { return currentPalette; },
    async applyArtwork(source, mode = currentMode) {
      currentMode = mode;
      const token = ++requestToken;
      const result = await engine.extractArtwork(source);
      if (token !== requestToken) return { ...result, stale: true, applied: false };
      currentPalette = result.palette;
      apply(document, currentPalette, currentMode);
      return { ...result, stale: false, applied: true };
    },
    applyMode(mode = 'dark') {
      currentMode = mode;
      currentPalette ??= engine.extractPixels(new Uint8ClampedArray(0));
      apply(document, currentPalette, currentMode);
      return currentPalette;
    },
    cancel() { requestToken += 1; },
  };
}
