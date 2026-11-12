import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';
import { angles, fmt, polar } from './geometry';

/**
 * Line drawing of a Konark Sun Temple chariot wheel: beaded double rim,
 * eight broad spokes with medallions and eight slender spokes between them.
 */
const HUB = 22;
const INNER_RIM = 74;
const MEDALLION = 48;

/** A broad spoke tapering from the hub to the inner rim. */
function broadSpoke(deg: number): string {
  const n = deg + 90;
  const a = polar(0, 0, HUB, deg);
  const b = polar(0, 0, INNER_RIM, deg);
  const off = (p: { x: number; y: number }, w: number) => polar(p.x, p.y, w, n);
  const offIn = (p: { x: number; y: number }, w: number) => polar(p.x, p.y, -w, n);
  return `M${fmt(off(a, 6))} L${fmt(off(b, 3.5))} L${fmt(offIn(b, 3.5))} L${fmt(offIn(a, 6))} Z`;
}

interface KonarkWheelProps {
  size: number;
  color: string;
  opacity?: number;
  style?: StyleProp<ViewStyle>;
}

export function KonarkWheel({ size, color, opacity = 1, style }: KonarkWheelProps) {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[{ width: size, height: size }, style]}
    >
      <Svg width={size} height={size} viewBox="-100 -100 200 200">
        <G opacity={opacity} stroke={color} fill="none" strokeLinejoin="round">
          <Circle r={97} strokeWidth={3} />
          <Circle r={84} strokeWidth={2} />
          <Circle r={INNER_RIM} strokeWidth={1.5} />
          {angles(32).map((deg) => {
            const p = polar(0, 0, 90.5, deg);
            return <Circle key={deg} cx={p.x} cy={p.y} r={2} fill={color} stroke="none" />;
          })}
          {angles(8).map((deg) => {
            const m = polar(0, 0, MEDALLION, deg);
            return (
              <G key={deg}>
                <Path d={broadSpoke(deg)} strokeWidth={1.6} />
                <Circle cx={m.x} cy={m.y} r={9} strokeWidth={1.6} />
                <Circle cx={m.x} cy={m.y} r={3} fill={color} stroke="none" />
              </G>
            );
          })}
          {angles(8, 22.5).map((deg) => {
            const a = polar(0, 0, HUB, deg);
            const b = polar(0, 0, INNER_RIM, deg);
            const m = polar(0, 0, MEDALLION + 6, deg);
            return (
              <G key={deg}>
                <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={1.4} />
                <Circle cx={m.x} cy={m.y} r={3.5} strokeWidth={1.2} />
              </G>
            );
          })}
          <Circle r={HUB} strokeWidth={2.4} />
          <Circle r={14} strokeWidth={1.4} />
          <Circle r={5} fill={color} stroke="none" />
        </G>
      </Svg>
    </View>
  );
}
