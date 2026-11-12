import { useId } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, G, Path, Pattern, Rect } from 'react-native-svg';

/**
 * A row of dancers in the style of Saura (Idital) wall paintings from
 * Rayagada and Gajapati: triangle bodies, stick limbs, hands linked from one
 * figure to the next.
 */
const UNIT_W = 30;
const UNIT_H = 40;
/** The figure is drawn 26 units wide; the arms stretch across the extra gap. */
const GAP = (UNIT_W - 26) / 2;

interface SauraFiguresProps {
  color: string;
  /** Row height; figures scale with it. */
  height?: number;
  opacity?: number;
  style?: StyleProp<ViewStyle>;
}

export function SauraFigures({ color, height = UNIT_H, opacity = 1, style }: SauraFiguresProps) {
  const id = `saura-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const k = height / UNIT_H;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[{ height, width: '100%' }, style]}
    >
      <Svg width="100%" height={height} opacity={opacity}>
        <Defs>
          <Pattern id={id} patternUnits="userSpaceOnUse" width={UNIT_W * k} height={height}>
            <G
              transform={`scale(${k}) translate(${GAP},0)`}
              fill={color}
              stroke={color}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <Circle cx={13} cy={5} r={3.6} stroke="none" />
              <Path d="M5,11 L21,11 L13,22 Z" stroke="none" />
              <Path d="M13,22 L6,31 L20,31 Z" stroke="none" />
              {/* Arms reach the tile edge, so neighbouring dancers hold hands. */}
              <Path d={`M5.5,11.5 L${-GAP},18.5 M20.5,11.5 L${26 + GAP},18.5`} strokeWidth={1.6} fill="none" />
              <Path d="M10,31 L7,35.5 L9.5,39.5 M16,31 L19,35.5 L16.5,39.5" strokeWidth={1.6} fill="none" />
            </G>
          </Pattern>
        </Defs>
        <Rect x="0" y="0" width="100%" height={height} fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
