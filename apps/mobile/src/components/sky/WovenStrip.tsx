import { useMemo, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { weaveStrip, type StripSegment } from './scene';

/**
 * Counts woven to scale (canvas "Data, woven"): each segment becomes threads of its colour across
 * the strip, `rows` wefts deep with a hand's misregistration. Decoration only: the numbers it shows
 * are always written out beside it, so it is hidden from screen readers.
 */
export function WovenStrip({
  segments,
  rows = 3,
  seed,
  width: fixedWidth,
}: {
  segments: readonly StripSegment[];
  rows?: number;
  /** Keeps the misregistration stable for one strip (a team id, a figure name). */
  seed: string;
  /** Total width in points; omit to fill the parent. */
  width?: number;
}) {
  const [measured, setMeasured] = useState(0);
  const width = fixedWidth ?? measured;
  const height = rows * 4;
  const bars = useMemo(() => (width > 0 ? weaveStrip(segments, width, rows, seed) : []), [segments, width, rows, seed]);
  const byColor = useMemo(() => {
    const m = new Map<string, string>();
    for (const b of bars) m.set(b.color, (m.get(b.color) ?? '') + `M${b.x} ${b.y}h${b.w}v3h${-b.w}Z`);
    return [...m];
  }, [bars]);
  return (
    <View
      aria-hidden
      onLayout={fixedWidth ? undefined : (e: LayoutChangeEvent) => setMeasured(e.nativeEvent.layout.width)}
      style={{ width: fixedWidth ?? '100%', height }}
    >
      {width > 0 ? (
        <Svg width={width} height={height}>
          {byColor.map(([color, d]) => (
            <Path key={color} d={d} fill={color} />
          ))}
        </Svg>
      ) : null}
    </View>
  );
}
