/**
 * Accessibility (HDP-22 section 1, FRS FR-12.5): text contrast in both palettes, WCAG 2.2 AA.
 * 4.5:1 for body text, 3:1 for large text (titles, hero lockup) and controls.
 */
import { darkColors, lightColors, type ColorPalette } from './colors';

const channel = (c: number) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`not a #rrggbb colour: ${hex}`);
  const n = parseInt(m[1]!, 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
};
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

type Key = keyof Omit<ColorPalette, 'swatches' | 'shadowRgb'>;
/** [text, background, minimum ratio] */
const PAIRS: [Key, Key, number][] = [
  ['text', 'background', 4.5],
  ['text', 'surface', 4.5],
  ['textBody', 'surface', 4.5],
  ['textMuted', 'surface', 4.5],
  ['textMuted', 'background', 4.5],
  ['onPrimary', 'primary', 4.5],
  ['onCta', 'cta', 4.5],
  ['onOpen', 'open', 4.5],
  ['neutral', 'neutralBg', 4.5],
  ['text', 'surfaceAlt', 4.5],
  ['textMuted', 'surfaceAlt', 4.5],
  ['onHero', 'hero', 4.5],
  ['onHeroMuted', 'hero', 4.5],
  ['onHeroAccent', 'hero', 3],
  ['success', 'successBg', 4.5],
  ['warning', 'warningBg', 4.5],
  ['danger', 'dangerBg', 4.5],
  ['info', 'infoBg', 4.5],
  ['onTabBarActive', 'tabBarActive', 4.5],
  ['tabBarInactive', 'tabBar', 4.5],
  // Focus indicator, non-text contrast (WCAG 1.4.11). `accent` itself is decorative only.
  ['focus', 'surface', 3],
  ['focus', 'background', 3],
];

describe.each([
  ['light', lightColors],
  ['dark', darkColors],
])('contrast in the %s palette (WCAG AA)', (_, palette) => {
  it.each(PAIRS)('%s on %s is at least %s:1', (fg, bg, min) => {
    expect(contrast(palette[fg] as string, palette[bg] as string)).toBeGreaterThanOrEqual(min);
  });
});
