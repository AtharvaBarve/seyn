import { createColourEngine, FALLBACK_PALETTE } from '../../../prototype/scripts/colourEngine.js';
import { createThemeController } from '../../../prototype/scripts/themeController.js';

export function createProductionThemeController(document) {
  const engine = createColourEngine({ maxEntries: 64 });
  const controller = createThemeController({ document, engine });
  return {
    get palette() { return controller.palette || FALLBACK_PALETTE; },
    applyArtwork(source, mode) { return controller.applyArtwork(source, mode); },
    applyMode(mode) { return controller.applyMode(mode); },
    cancel() { controller.cancel(); },
  };
}
