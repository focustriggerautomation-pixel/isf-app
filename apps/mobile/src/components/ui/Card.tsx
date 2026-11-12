import { useId, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { PressableScale } from './motion';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { KonarkWheel } from '@/components/motifs';
import { useTheme, type SwatchName } from '@/theme';
import { OnHeroProvider } from './onHero';

type CardTone = 'default' | 'highlight' | 'warning' | 'danger' | 'hero';

interface CardProps {
  children: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** `hero` is the event banner (light mint to cream; night forest in dark mode); text inside uses the onHero colours. */
  tone?: CardTone;
  /** Hero cards only: where the Konark wheel watermark sits. */
  wheel?: 'corner' | 'center' | 'none';
  /** Default cards only: wash the card in one of the palette colours. */
  swatch?: SwatchName;
  /** A thick coloured left edge that codes the card at a glance (status, team). */
  stripe?: string;
}

/** Konark wheel watermark sizes (dp); it echoes the wheels in the ISF logo. */
const WHEEL = { corner: 230, center: 300 } as const;

/** Strength of the decoration: on the light banner it stays a whisper. */
const DECOR = {
  light: { sun: 0.22, leaf: 0.1, lines: 0.1, wheel: 0.1 },
  dark: { sun: 0.22, leaf: 0.3, lines: 0.14, wheel: 0.12 },
} as const;

/** The website's topographic contour lines (gold, and dashed forest green). */
const CONTOURS = {
  gold: 'M-100,200 Q200,100 600,220 T1500,150 M-100,350 Q300,250 800,380 T1500,300 M-100,500 Q400,420 900,520 T1500,480 M-100,680 Q500,580 1100,700 T1500,650',
  forest:
    'M-50,280 Q250,180 700,300 T1550,230 M-50,430 Q350,330 850,450 T1550,400 M-50,600 Q450,520 1000,620 T1550,580',
};

/**
 * The website's hero, as a card background: a diagonal wash (mint to cream in
 * light mode, night forest in dark mode), a gold sunbeam glow, a green glow
 * and faint contour lines, with a Konark wheel watermark.
 */
function HeroBackdrop({ wheel }: { wheel: 'corner' | 'center' | 'none' }) {
  const { colors, isDark } = useTheme();
  const decor = isDark ? DECOR.dark : DECOR.light;
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <>
      {/* Explicit 100% size: on the web an <svg> otherwise keeps its square viewBox ratio and stops short. */}
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        pointerEvents="none"
      >
        <Defs>
          <LinearGradient id={`wash-${id}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={colors.hero} />
            <Stop offset="0.55" stopColor={colors.heroMid} />
            <Stop offset="1" stopColor={colors.heroEnd} />
          </LinearGradient>
          <RadialGradient id={`sun-${id}`} cx="50" cy="0" rx="70" ry="45" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={colors.accent} stopOpacity={decor.sun} />
            <Stop offset="1" stopColor={colors.accent} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={`leaf-${id}`} cx="100" cy="65" rx="45" ry="45" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={colors.swatches.moss.solid} stopOpacity={decor.leaf} />
            <Stop offset="1" stopColor={colors.swatches.moss.solid} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#wash-${id})`} />
        <Rect x="0" y="0" width="100" height="100" fill={`url(#sun-${id})`} />
        <Rect x="0" y="0" width="100" height="100" fill={`url(#leaf-${id})`} />
      </Svg>
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        pointerEvents="none"
        opacity={decor.lines}
      >
        <Path d={CONTOURS.gold} fill="none" stroke={colors.accent} strokeWidth={2} />
        <Path
          d={CONTOURS.forest}
          fill="none"
          stroke={colors.swatches.moss.solid}
          strokeWidth={2}
          strokeDasharray="8 10"
        />
      </Svg>
      {wheel === 'corner' ? (
        <KonarkWheel
          size={WHEEL.corner}
          color={colors.accent}
          opacity={decor.wheel}
          style={{ position: 'absolute', top: -WHEEL.corner * 0.35, right: -WHEEL.corner * 0.35 }}
        />
      ) : wheel === 'center' ? (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}
        >
          <KonarkWheel size={WHEEL.center} color={colors.accent} opacity={decor.wheel} />
        </View>
      ) : null}
    </>
  );
}

export function Card({
  children,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  style,
  testID,
  tone = 'default',
  wheel = 'corner',
  swatch,
  stripe,
}: CardProps) {
  const { colors, radii, spacing, shadows } = useTheme();
  const hero = tone === 'hero';
  const wash = tone === 'default' && swatch ? colors.swatches[swatch].tint : null;
  const borderColor = {
    default: wash ?? colors.border,
    highlight: colors.accent,
    warning: colors.warning,
    danger: colors.danger,
    hero: colors.heroBorder,
  }[tone];
  const base: ViewStyle = {
    backgroundColor: hero ? colors.hero : (wash ?? colors.surface),
    borderRadius: radii.lg,
    borderCurve: 'continuous',
    borderWidth: tone === 'default' || hero ? 1 : 1.5,
    borderColor,
    padding: hero ? spacing.xl : spacing.lg,
    gap: spacing.sm,
    overflow: hero ? 'hidden' : undefined,
    boxShadow: shadows.card,
    ...(stripe && !hero ? { borderLeftWidth: 5, borderLeftColor: stripe } : null),
  };
  const content = hero ? (
    <OnHeroProvider value>
      <HeroBackdrop wheel={wheel} />
      {children}
    </OnHeroProvider>
  ) : (
    children
  );
  if (!onPress) {
    return (
      <View style={[base, style]} testID={testID} accessibilityLabel={accessibilityLabel}>
        {content}
      </View>
    );
  }
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      testID={testID}
      // The gradient covers the background colour, so a hero card dims instead.
      style={({ pressed }) => [
        base,
        pressed && (hero ? { opacity: 0.9 } : { backgroundColor: colors.surfaceAlt }),
        style,
      ]}
    >
      {content}
    </PressableScale>
  );
}
