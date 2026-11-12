import { useColorScheme } from 'react-native';
import { useAfterDark, useAppearance } from './appearance';
import { darkColors, lightColors, type ColorPalette } from './colors';
import { buildShadows, type Shadows } from './shadows';
import { MIN_TOUCH_TARGET, radii, spacing } from './spacing';
import { fonts, typography } from './typography';

interface Theme {
  colors: ColorPalette;
  spacing: typeof spacing;
  radii: typeof radii;
  typography: typeof typography;
  fonts: typeof fonts;
  shadows: Shadows;
  minTouchTarget: number;
  isDark: boolean;
}

function buildTheme(isDark: boolean): Theme {
  const colors = isDark ? darkColors : lightColors;
  return {
    colors,
    spacing,
    radii,
    typography,
    fonts,
    shadows: buildShadows(colors),
    minTouchTarget: MIN_TOUCH_TARGET,
    isDark,
  };
}

const lightTheme = buildTheme(false);
const darkTheme = buildTheme(true);

/** The palette the person chose: the sky's (forest night after dusk) unless they picked another. */
export function useTheme(): Theme {
  const appearance = useAppearance();
  const system = useColorScheme();
  const afterDark = useAfterDark();
  const dark =
    appearance === 'dark' || (appearance === 'system' && system === 'dark') || (appearance === 'sky' && afterDark);
  return dark ? darkTheme : lightTheme;
}

export { isAfterDark, loadAppearance, setAppearance, useAppearance, type Appearance } from './appearance';
export { SKY, SWATCH_ORDER } from './colors';
export { GUTTER } from './spacing';
export type { ColorPalette, Swatch, SwatchName } from './colors';
export type { TextVariant } from './typography';
