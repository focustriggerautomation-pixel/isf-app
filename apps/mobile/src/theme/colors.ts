/**
 * Colour tokens from the approved redesign, "Warp and weft" (design canvas, Colour section): the
 * website's palette tuned for a phone in sunlight. `palette` holds the raw values; components use
 * the semantic names in `ColorPalette`, never hex literals. Text/background pairs meet WCAG AA
 * (4.5:1) in both palettes (contrast.test.ts).
 *
 * Ember is the thread: it marks what is alive (the current step, the active tab, a knot). It never
 * carries small text on light grounds; step-forward buttons use the deeper Ember ink instead.
 * Forest is for opening things (Open pass), Ember ink for the step forward, outline for the rest.
 */
const palette = {
  // Daylight
  ivory: '#fcfbf8',
  forest: '#0d281e',
  moss: '#1f6b52',
  ember: '#e87042',
  emberInk: '#b5552f',
  emberDeep: '#9a4524',
  goldInk: '#8c671b',
  goldDeep: '#7a5a14',
  ink: '#1c1917',
  inkSoft: '#44403c',
  stone: '#6b645c',
  stoneDeep: '#4f4a44',
  hairline: '#ece6db',
  outline: '#d8d0c2',
  handle: '#e0d6c6',
  knot: '#b9ae9e',
  linen: '#f5f1e8',
  linenDeep: '#efeae0',
  mintTint: '#e4f0ea',
  goldTint: '#fbf3df',
  emberTint: '#fbede6',
  redTint: '#fbe9e7',
  red: '#a3221b',
  white: '#ffffff',
  // Forest night
  night: '#081a14',
  canopy: '#0d281e',
  grove: '#143e30',
  groveLine: '#24503f',
  lichen: '#c8d1cd',
  sage: '#a9b8b1',
  turmeric: '#d6b25e',
  mint: '#8fcfb4',
} as const;

export interface Swatch {
  solid: string;
  onSolid: string;
  tint: string;
  ink: string;
}

export type SwatchName = 'terracotta' | 'gold' | 'forest' | 'clay' | 'moss' | 'charcoal';
/** Neighbouring tiles cycle through this order, so no two side by side look alike. */
export const SWATCH_ORDER: readonly SwatchName[] = ['terracotta', 'gold', 'forest', 'clay', 'moss', 'charcoal'];

export interface ColorPalette {
  /** Page background (Ivory by day, Night after dark). */
  background: string;
  /** Cards, inputs and sheets. */
  surface: string;
  /** Pressed and secondary surfaces (linen). */
  surfaceAlt: string;
  /** Hairlines between rows and around cards. */
  border: string;
  /** Headings, values and emphasised text. */
  text: string;
  /** Running body copy. */
  textBody: string;
  textMuted: string;
  textInverse: string;
  /** Links, icons, selected states and secondary actions (Moss). */
  primary: string;
  primaryPressed: string;
  onPrimary: string;
  /** Tinted background for selected items and icon wells. */
  primarySoft: string;
  /** Filled step-forward buttons (Ember ink). */
  cta: string;
  ctaPressed: string;
  onCta: string;
  /** Filled "open something" actions (Forest by day, Ivory at night). */
  open: string;
  onOpen: string;
  /** The thread: current step, knots, the active tab's stitch. Decoration, never small text on light. */
  ember: string;
  emberSoft: string;
  /** Decorative highlight: focus rings, motifs and glows. */
  accent: string;
  accentSoft: string;
  /** Outlined controls and chips. */
  outline: string;
  /** The grab handle on sheets. */
  handle: string;
  /** An unreached knot on a journey thread. */
  knot: string;
  /**
   * The event's dark panels: the sky hero, the sign-in hero, "tonight" cards. Always forest, in both
   * palettes, with text in the onHero colours.
   */
  hero: string;
  heroMid: string;
  heroEnd: string;
  onHero: string;
  onHeroMuted: string;
  onHeroAccent: string;
  heroBorder: string;
  /** Translucent panels inside a hero (the eyebrow pill, the notification bell). */
  heroPanel: string;
  /** The floating tab bar (frosted). */
  tabBar: string;
  /** Behind the selected tab's icon. */
  tabBarActive: string;
  /** Icon and label of the selected tab. */
  onTabBarActive: string;
  tabBarInactive: string;
  /** Gold hairline around the floating tab bar and the pass medal. */
  tabBarBorder: string;
  success: string;
  successBg: string;
  warning: string;
  warningBg: string;
  danger: string;
  dangerBg: string;
  info: string;
  infoBg: string;
  neutral: string;
  neutralBg: string;
  /** Off-state track of switches. */
  controlTrack: string;
  /** White tile behind partner logos and the QR pass (both assume white), in both modes. */
  logoTile: string;
  /** Behind the QR camera preview while it starts: dark in both modes, like a viewfinder. */
  scanner: string;
  focus: string;
  overlay: string;
  /** Shadow tint as an "r, g, b" triplet (see theme/shadows). */
  shadowRgb: string;
  swatches: Record<SwatchName, Swatch>;
}

export const lightColors: ColorPalette = {
  background: palette.ivory,
  surface: palette.white,
  surfaceAlt: palette.linen,
  border: palette.hairline,
  text: palette.ink,
  textBody: palette.inkSoft,
  textMuted: palette.stone,
  textInverse: palette.ivory,
  primary: palette.moss,
  primaryPressed: palette.forest,
  onPrimary: palette.ivory,
  primarySoft: palette.mintTint,
  cta: palette.emberInk,
  ctaPressed: palette.emberDeep,
  onCta: palette.white,
  open: palette.forest,
  onOpen: palette.ivory,
  ember: palette.ember,
  emberSoft: palette.emberTint,
  accent: palette.turmeric,
  accentSoft: palette.goldTint,
  outline: palette.outline,
  handle: palette.handle,
  knot: palette.knot,
  hero: palette.forest,
  heroMid: '#0f2c21',
  heroEnd: palette.night,
  onHero: palette.ivory,
  onHeroMuted: palette.lichen,
  onHeroAccent: palette.turmeric,
  heroBorder: 'rgba(214, 178, 94, 0.3)',
  heroPanel: 'rgba(252, 251, 248, 0.1)',
  tabBar: palette.ivory,
  tabBarActive: palette.ivory,
  onTabBarActive: palette.forest,
  tabBarInactive: palette.stone,
  tabBarBorder: 'rgba(214, 178, 94, 0.4)',
  success: palette.moss,
  successBg: palette.mintTint,
  warning: palette.goldDeep,
  warningBg: palette.goldTint,
  danger: palette.red,
  dangerBg: palette.redTint,
  info: '#2b5868',
  infoBg: '#e3edf0',
  neutral: palette.stoneDeep,
  neutralBg: palette.linenDeep,
  controlTrack: palette.outline,
  logoTile: palette.white,
  scanner: '#0a1d16',
  // Gold ink: a focus ring needs 3:1 on white and ivory (WCAG 1.4.11).
  focus: palette.goldInk,
  overlay: 'rgba(8, 26, 20, 0.55)',
  shadowRgb: '8, 26, 20',
  swatches: {
    terracotta: { solid: '#c25e38', onSolid: palette.white, tint: palette.emberTint, ink: palette.emberDeep },
    gold: { solid: palette.turmeric, onSolid: palette.forest, tint: palette.goldTint, ink: palette.goldDeep },
    forest: { solid: palette.moss, onSolid: palette.ivory, tint: palette.mintTint, ink: palette.moss },
    clay: { solid: palette.emberInk, onSolid: palette.white, tint: '#f6e9e1', ink: palette.emberDeep },
    moss: { solid: palette.forest, onSolid: palette.ivory, tint: '#eef6f2', ink: palette.forest },
    charcoal: { solid: palette.inkSoft, onSolid: palette.white, tint: palette.linenDeep, ink: palette.stoneDeep },
  },
};

export const darkColors: ColorPalette = {
  background: palette.night,
  surface: palette.canopy,
  surfaceAlt: palette.grove,
  border: palette.groveLine,
  text: palette.ivory,
  textBody: '#e3e8e5',
  textMuted: palette.lichen,
  textInverse: palette.night,
  primary: palette.mint,
  primaryPressed: '#7bbfa3',
  onPrimary: palette.night,
  primarySoft: palette.grove,
  // At night Ember may carry text (5.8:1 against canopy) and the step forward glows.
  cta: palette.ember,
  ctaPressed: '#d4602f',
  onCta: palette.forest,
  open: palette.ivory,
  onOpen: palette.forest,
  ember: palette.ember,
  emberSoft: '#3a2015',
  accent: palette.turmeric,
  accentSoft: '#2a2210',
  outline: palette.groveLine,
  handle: palette.groveLine,
  knot: '#4f6b60',
  // One step up from the night page, so forest panels still read as raised (canvas "Forest night").
  hero: '#0f2c21',
  heroMid: palette.canopy,
  heroEnd: '#06140f',
  onHero: palette.ivory,
  onHeroMuted: palette.lichen,
  onHeroAccent: palette.turmeric,
  heroBorder: 'rgba(214, 178, 94, 0.3)',
  heroPanel: 'rgba(252, 251, 248, 0.08)',
  tabBar: palette.canopy,
  tabBarActive: palette.canopy,
  onTabBarActive: palette.ivory,
  tabBarInactive: palette.sage,
  tabBarBorder: 'rgba(214, 178, 94, 0.3)',
  success: palette.mint,
  successBg: palette.grove,
  warning: '#f0cf86',
  warningBg: '#2a2210',
  danger: '#ff9c8f',
  dangerBg: '#47201b',
  info: '#9cc6d6',
  infoBg: '#16303a',
  neutral: palette.lichen,
  neutralBg: palette.grove,
  controlTrack: palette.groveLine,
  logoTile: palette.white,
  scanner: palette.night,
  focus: palette.turmeric,
  overlay: 'rgba(0, 0, 0, 0.6)',
  shadowRgb: '0, 0, 0',
  swatches: {
    terracotta: { solid: '#c25e38', onSolid: palette.white, tint: '#2a1a12', ink: '#e9a385' },
    gold: { solid: palette.turmeric, onSolid: palette.forest, tint: '#2a2210', ink: '#f0cf86' },
    forest: { solid: '#318a6e', onSolid: palette.white, tint: palette.grove, ink: palette.mint },
    clay: { solid: palette.emberInk, onSolid: palette.white, tint: '#2b1610', ink: '#e9a385' },
    moss: { solid: palette.moss, onSolid: palette.ivory, tint: '#10302a', ink: palette.mint },
    charcoal: { solid: '#4a5752', onSolid: palette.white, tint: '#1b2420', ink: '#dfd6c4' },
  },
};

/** The sky hero's own colours (canvas `skyAt` keyframes), independent of the light/dark choice. */
export const SKY = {
  turmeric: palette.turmeric,
  ember: palette.ember,
  ivory: palette.ivory,
  mint: palette.mint,
  forest: palette.forest,
  lichen: palette.lichen,
  lamp: '#fbd58a',
} as const;
