/**
 * Jatha, the Help Desk's mascot: a headphone-wearing sprout character whose
 * face and surrounding motion react to the assistant's current state. Ported
 * from the approved design-canvas artwork (`Ask.dc.html` / `Onboarding.dc.html`),
 * same `viewBox="0 0 56 60"` and silhouette (headphone band, ear cups, head
 * capsule, sprout, face oval, scarf with two diamond accents).
 *
 * Jatha's own artwork colors are fixed brand/identity colors — the cream
 * head, dark face, ember ears and scarf, gold accents — and must NOT flip
 * with the app's light/dark theme the way `useTheme()`'s adaptive tokens do
 * (e.g. `colors.primary` turns mint-green in dark mode, which would distort
 * the mascot's face). So these are literal hex constants, not theme tokens —
 * the same way a logo or app icon stays constant across theme modes.
 */
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { useReducedMotion } from '@/components/ui/useReducedMotion';

export type JathaState = 'idle' | 'listening' | 'thinking' | 'answering' | 'success';

const CREAM = '#FBF1DE'; // head capsule + headphone band
const EMBER = '#E87042'; // ear cups, scarf, scarf diamonds
const FOREST_DARK = '#0D281E'; // face oval
const IVORY = '#FCFBF8'; // eyes, mouth, face-group strokes
const GOLD = '#D6B25E'; // sparkle, thinking dots, thinking/success ring
const MOSS_DARK = '#1F6B52'; // sprout darker leaf + listening ring
const MOSS_LIGHT = '#8FCFB4'; // sprout lighter leaf
const TERRACOTTA = '#B5552F'; // answering ring (== existing terracottaCta token value)

const RING_COLOR: Record<JathaState, string | null> = {
  idle: null,
  listening: MOSS_DARK,
  thinking: GOLD,
  answering: TERRACOTTA,
  success: GOLD,
};

/** Closed, friendly crescent eyes: idle / answering / success. */
function ClosedEyes() {
  return (
    <G stroke={IVORY} strokeWidth={1.6} strokeLinecap="round" fill="none">
      <Path d="M20 30 Q22.5 32.5 25 30" />
      <Path d="M31 30 Q33.5 32.5 36 30" />
    </G>
  );
}

/** Open, round, attentive eyes: listening / thinking. `liftY` shifts them up for thinking. */
function OpenEyes({ liftY = 0 }: { liftY?: number }) {
  return (
    <G fill={IVORY}>
      <Circle cx={22.5} cy={30.5 - liftY} r={2.1} />
      <Circle cx={33.5} cy={30.5 - liftY} r={2.1} />
    </G>
  );
}

/** Small furrowed eyebrows, thinking only. */
function Eyebrows() {
  return (
    <G stroke={IVORY} strokeWidth={1.4} strokeLinecap="round">
      <Path d="M19.5 25.5 L25 24.5" />
      <Path d="M31 24.5 L36.5 25.5" />
    </G>
  );
}

/** Closed, content smile: idle / success / the resting part of answering. */
function SmileMouth() {
  return <Path d="M23 36 Q28 40 33 36" stroke={IVORY} strokeWidth={1.6} strokeLinecap="round" fill="none" />;
}

/** Open talking mouth: answering. */
function TalkingMouth() {
  return <Ellipse cx={28} cy={37} rx={4} ry={3} fill={IVORY} />;
}

/** Small four-point sparkle, success only. */
function Sparkle() {
  return <Path d="M40 16 L41.3 19.4 L44.7 20.7 L41.3 22 L40 25.4 L38.7 22 L35.3 20.7 L38.7 19.4 Z" fill={GOLD} />;
}

function FaceGroup({ state }: { state: JathaState }) {
  switch (state) {
    case 'listening':
      return <OpenEyes />;
    case 'thinking':
      return (
        <>
          <OpenEyes liftY={1.5} />
          <Eyebrows />
        </>
      );
    case 'answering':
      return (
        <>
          <ClosedEyes />
          <TalkingMouth />
        </>
      );
    case 'success':
      return (
        <>
          <ClosedEyes />
          <SmileMouth />
          <Sparkle />
        </>
      );
    case 'idle':
    default:
      return (
        <>
          <ClosedEyes />
          <SmileMouth />
        </>
      );
  }
}

/** The always-present base artwork: headphone band, ear cups, head, sprout, scarf. */
function BaseArtwork() {
  return (
    <>
      {/* Headphone band */}
      <Path d="M8 22 Q28 2 48 22" stroke={EMBER} strokeWidth={3.4} strokeLinecap="round" fill="none" />
      {/* Ear cups */}
      <Circle cx={8} cy={24} r={5.4} fill={EMBER} />
      <Circle cx={48} cy={24} r={5.4} fill={EMBER} />
      {/* Head capsule */}
      <Rect x={10} y={10} width={36} height={38} rx={18} fill={CREAM} />
      {/* Sprout */}
      <Path d="M28 9 C24.5 9 21.5 6.3 21 2.4 C25.2 3 27.6 5.7 28 9 Z" fill={MOSS_DARK} />
      <Path d="M28 9 C31.5 9 34.5 6.6 35.2 3 C30.8 3.3 28.4 5.8 28 9 Z" fill={MOSS_LIGHT} />
      {/* Face oval */}
      <Ellipse cx={28} cy={32} rx={13.5} ry={11.5} fill={FOREST_DARK} />
      {/* Scarf */}
      <Path d="M14 44 Q28 50 42 44 L42 48 Q28 54 14 48 Z" fill={EMBER} />
      <Rect x={22.5} y={46.3} width={4} height={4} rx={0.6} fill={GOLD} transform="rotate(45 24.5 48.3)" />
      <Rect x={29.5} y={46.3} width={4} height={4} rx={0.6} fill={GOLD} transform="rotate(45 31.5 48.3)" />
    </>
  );
}

const FADE_MS = 180;

/** The pulsing ring behind the head: visible whenever `state !== 'idle'`. */
function PulsingRing({ size, color, reduced }: { size: number; color: string; reduced: boolean }) {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(0.55);

  useEffect(() => {
    if (reduced) {
      scale.value = 1.08;
      opacity.value = 0.35;
      return;
    }
    scale.value = withRepeat(withTiming(1.22, { duration: 900, easing: Easing.out(Easing.quad) }), -1, true);
    opacity.value = withRepeat(withTiming(0.15, { duration: 900, easing: Easing.out(Easing.quad) }), -1, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        style,
        {
          borderRadius: size / 2,
          borderWidth: 2,
          borderColor: color,
        },
      ]}
    />
  );
}

/** One dot of `ThinkingDots`, bouncing on its own delayed schedule. */
function ThinkingDot({ index, reduced }: { index: number; reduced: boolean }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    if (reduced) {
      progress.value = 0.6;
      return;
    }
    progress.value = withRepeat(
      withSequence(
        withTiming(0, { duration: index * 120 }),
        withTiming(1, { duration: 260, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 260, easing: Easing.in(Easing.quad) }),
        withTiming(0, { duration: 460 - index * 120 }),
      ),
      -1,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: -progress.value * 5 }],
    opacity: reduced ? 0.6 : 0.5 + progress.value * 0.5,
  }));

  return <Animated.View style={[style, dotStyle]} />;
}

/** Three dots that bounce in sequence above the head: thinking only. */
function ThinkingDots({ size, reduced }: { size: number; reduced: boolean }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: -size * 0.28,
        left: 0,
        right: 0,
        flexDirection: 'row',
        justifyContent: 'center',
        gap: 4,
      }}
    >
      <ThinkingDot index={0} reduced={reduced} />
      <ThinkingDot index={1} reduced={reduced} />
      <ThinkingDot index={2} reduced={reduced} />
    </View>
  );
}

/** One bar of `ListeningBars`, pulsing in height on its own offset schedule. */
function ListeningBar({ index, reduced }: { index: number; reduced: boolean }) {
  const level = useSharedValue(0.4);

  useEffect(() => {
    if (reduced) {
      level.value = 0.7;
      return;
    }
    level.value = withRepeat(
      withSequence(withTiming(0.3, { duration: 220 + index * 60 }), withTiming(1, { duration: 220 + index * 60 })),
      -1,
      true,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  const style = useAnimatedStyle(() => ({ height: 6 + level.value * 10 }));

  return <Animated.View style={[style, barStyle]} />;
}

/** Three bars beside the head that pulse in height: listening only. */
function ListeningBars({ size, reduced }: { size: number; reduced: boolean }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        right: -size * 0.3,
        top: 0,
        bottom: 0,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
      }}
    >
      <ListeningBar index={0} reduced={reduced} />
      <ListeningBar index={1} reduced={reduced} />
      <ListeningBar index={2} reduced={reduced} />
    </View>
  );
}

const dotStyle = { width: 5, height: 5, borderRadius: 2.5, backgroundColor: GOLD };
const barStyle = { width: 3, borderRadius: 1.5, backgroundColor: MOSS_DARK };

interface JathaMascotProps {
  state: JathaState;
  size?: number;
  testID?: string;
}

/** The reactive Help Desk mascot: one SVG face that cross-fades between five expressions. */
export function JathaMascot({ state, size = 46, testID }: JathaMascotProps) {
  const reduced = useReducedMotion();
  const faceOpacity = useSharedValue(1);

  useEffect(() => {
    if (reduced) {
      faceOpacity.value = 1;
      return;
    }
    faceOpacity.value = 0;
    faceOpacity.value = withTiming(1, { duration: FADE_MS, easing: Easing.out(Easing.quad) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, reduced]);

  const faceStyle = useAnimatedStyle(() => ({ opacity: faceOpacity.value }));

  const ringColor = RING_COLOR[state];

  return (
    <View
      testID={testID}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={{ width: size, height: size }}
    >
      {ringColor && <PulsingRing size={size} color={ringColor} reduced={reduced} />}
      {state === 'thinking' && <ThinkingDots size={size} reduced={reduced} />}
      {state === 'listening' && <ListeningBars size={size} reduced={reduced} />}
      <Animated.View style={[{ width: size, height: size }, faceStyle]}>
        <Svg width={size} height={size} viewBox="0 0 56 60">
          <BaseArtwork />
          <FaceGroup state={state} />
        </Svg>
      </Animated.View>
    </View>
  );
}
