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
  return {
    get palette() { return currentPalette; },
    async applyArtwork(source, mode = 'dark') {
      const token = ++requestToken;
      const result = await engine.extractArtwork(source);
      if (token !== requestToken) return { ...result, stale: true, applied: false };
      currentPalette = result.palette;
      apply(document, currentPalette, mode);
      return { ...result, stale: false, applied: true };
    },
    applyMode(mode = 'dark') {
      if (currentPalette) apply(document, currentPalette, mode);
      return currentPalette;
    },
    cancel() { requestToken += 1; },
  };
}
