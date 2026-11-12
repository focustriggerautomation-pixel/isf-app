import { useMemo } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { DEFAULT_COLS, DEFAULT_ROWS, weaveBars } from './weave';

/**
 * A static, presentational rendering of `weaveBars` as a seeded ikat-weave
 * band, filling exactly `width x height` regardless of `rowsUsed` (a compact
 * band still spans the full given height, not a fraction of it). Decorative
 * only: hidden from screen readers, no animation — the canvas's wipe-reveal
 * is out of scope here.
 */
interface WovenBandProps {
  seed: string;
  width: number;
  height: number;
  cols?: number;
  rows?: number;
  rowsUsed?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function WovenBand({ seed, width, height, cols, rows, rowsUsed, style, testID }: WovenBandProps) {
  const resolvedCols = cols ?? DEFAULT_COLS;
  const resolvedRows = rows ?? DEFAULT_ROWS;
  const resolvedRowsUsed = rowsUsed ?? resolvedRows;

  // `cellWidth` always spans the full width across `cols` columns; `cellHeight`
  // always spans the full height across `rowsUsed` rows (not `rows`), so the
  // rendered band fills exactly `width x height` whether it uses 1 row (the
  // Sign-in hero's compact strip) or 2 (the Pass's compact band).
  //
  // Memoized: `weaveBars` is a pure function of these exact inputs, but this
  // component can re-render on every keystroke of a parent form (e.g.
  // LoginScreen) with none of its own inputs changing — recomputing a fresh
  // array of bars (and churning ~35-240 View elements) on every such render
  // is wasted work.
  const bars = useMemo(
    () =>
      weaveBars({
        seed,
        cols,
        rows,
        rowsUsed,
        cellWidth: width / resolvedCols,
        cellHeight: height / resolvedRowsUsed,
      }),
    [seed, width, height, cols, rows, rowsUsed, resolvedCols, resolvedRowsUsed],
  );

  return (
    <View
      testID={testID}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[{ width, height, overflow: 'hidden' }, style]}
    >
      {bars.map((bar, index) => (
        <View
          key={index}
          style={{
            position: 'absolute',
            left: bar.x,
            top: bar.y,
            width: bar.w,
            height: bar.h,
            backgroundColor: bar.color,
            borderRadius: 1,
          }}
        />
      ))}
    </View>
  );
}
