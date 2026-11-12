import type { ColorPalette } from './colors';

/**
 * Elevation is earned (canvas "Space and shape"): lists and cards stay flat on hairlines. Only things
 * that float above the page (the tab bar, sheets and the pass) cast a warm shadow, 0 20 40 −20 in
 * forest at 45%.
 */
export const buildShadows = (c: ColorPalette) =>
  ({
    /** Cards: flat, separated by their hairline. */
    card: '0px 0px 0px rgba(0, 0, 0, 0)',
    /** Sheets, the tab bar and the pass. */
    raised: `0px 20px 40px -20px rgba(${c.shadowRgb}, 0.45)`,
    /** The sheet edge rising over the sky. */
    sheet: `0px -18px 40px -24px rgba(${c.shadowRgb}, 0.55)`,
    cta: `0px 10px 22px -12px rgba(181, 85, 47, 0.6)`,
  }) as const;

export type Shadows = ReturnType<typeof buildShadows>;
