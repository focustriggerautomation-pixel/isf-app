import { useId } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, Path, Pattern, Rect } from 'react-native-svg';

/**
 * "Phoda kumbha" temple-spire border from Sambalpuri and Bomkai saris: a run
 * of stepped spires standing on a baseline. `pointing="down"` hangs the
 * spires from the top edge instead.
 */
interface TempleBorderProps {
  color: string;
  height?: number;
  opacity?: number;
  pointing?: 'up' | 'down';
  style?: StyleProp<ViewStyle>;
}

export function TempleBorder({ color, height = 16, opacity = 1, pointing = 'up', style }: TempleBorderProps) {
  const id = `temple-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const h = height;
  const w = Math.round(h * 1.4);
  const apex = h * 0.3;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[{ height: h, width: '100%' }, style]}
    >
      <Svg
        width="100%"
        height={h}
        style={pointing === 'down' ? { transform: [{ scaleY: -1 }] } : undefined}
        opacity={opacity}
      >
        <Defs>
          <Pattern id={id} patternUnits="userSpaceOnUse" width={w} height={h}>
            {/* Outer spire with a stepped shoulder, inner solid spire and a kalasha dot. */}
            <Path
              d={`M0,${h} L${w * 0.18},${h * 0.72} L${w * 0.3},${h * 0.72} L${w / 2},${apex} L${w * 0.7},${h * 0.72} L${w * 0.82},${h * 0.72} L${w},${h}`}
              stroke={color}
              strokeWidth={1.2}
              strokeLinejoin="round"
              fill="none"
            />
            <Path d={`M${w * 0.36},${h} L${w / 2},${h * 0.58} L${w * 0.64},${h} Z`} fill={color} />
            <Circle cx={w / 2} cy={apex - 2.4} r={1.2} fill={color} />
          </Pattern>
        </Defs>
        <Rect x="0" y="0" width="100%" height={h} fill={`url(#${id})`} />
        <Rect x="0" y={h - 1.4} width="100%" height={1.4} fill={color} />
      </Svg>
    </View>
  );
}
