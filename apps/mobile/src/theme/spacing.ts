export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

/** Screen gutter (canvas "Space and shape": a 4-point scale with a 20-point gutter). */
export const GUTTER = 20;

/** Corners soften as an element becomes more like a held object: chip, field, card, pass and sheet. */
export const radii = {
  sm: 8,
  md: 14,
  lg: 20,
  xl: 28,
  pill: 999,
} as const;

/** Minimum touch target (Android 48dp / iOS 44pt — we use the larger). */
export const MIN_TOUCH_TARGET = 48;
