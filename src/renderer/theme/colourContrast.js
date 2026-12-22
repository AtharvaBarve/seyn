import { Contrast } from '../../../node_modules/@material/material-color-utilities/contrast/contrast.js';
import { Hct } from '../../../node_modules/@material/material-color-utilities/hct/hct.js';
import { argbFromHex, hexFromArgb } from '../../../node_modules/@material/material-color-utilities/utils/string_utils.js';

export const WCAG_AA_NORMAL = 4.5;
export const WCAG_AA_LARGE = 3;

export function contrastRatio(foreground, background) {
  const foregroundTone = Hct.fromInt(argbFromHex(foreground)).tone;
  const backgroundTone = Hct.fromInt(argbFromHex(background)).tone;
  return Contrast.ratioOfTones(foregroundTone, backgroundTone);
}

export function passesContrast(foreground, background, minimum = WCAG_AA_NORMAL) {
  return contrastRatio(foreground, background) >= minimum;
}

export function accessibleOnColor(background, preferred = ['#ffffff', '#000000'], minimum = WCAG_AA_NORMAL) {
  const candidates = preferred.filter((value) => passesContrast(value, background, minimum));
  if (candidates.length) {
    return candidates.sort((a, b) => contrastRatio(b, background) - contrastRatio(a, background))[0];
  }
  return contrastRatio('#ffffff', background) >= contrastRatio('#000000', background) ? '#ffffff' : '#000000';
}

export function toneAdjustedColor(source, tone) {
  const hct = Hct.fromInt(argbFromHex(source));
  hct.tone = Math.max(0, Math.min(100, tone));
  return hexFromArgb(hct.toInt());
}

export function validateThemeContrast(theme) {
  const checks = {
    primary: contrastRatio(theme.onPrimary, theme.primary),
    primaryContainer: contrastRatio(theme.onPrimaryContainer, theme.primaryContainer),
    selected: contrastRatio(theme.selectedText, theme.selectedBackground),
    focus: contrastRatio(theme.focus, theme.surface),
    text: contrastRatio(theme.text, theme.background),
    secondaryText: contrastRatio(theme.secondaryText, theme.background),
  };
  return {
    checks,
    valid: checks.primary >= WCAG_AA_NORMAL
      && checks.primaryContainer >= WCAG_AA_NORMAL
      && checks.selected >= WCAG_AA_NORMAL
      && checks.focus >= WCAG_AA_LARGE
      && checks.text >= WCAG_AA_NORMAL
      && checks.secondaryText >= WCAG_AA_LARGE,
  };
}
