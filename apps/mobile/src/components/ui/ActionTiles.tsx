import { Ionicons } from '@expo/vector-icons';
import { useWindowDimensions, View } from 'react-native';
import { Appear, PressableScale } from './motion';
import { SWATCH_ORDER, useTheme, type SwatchName } from '@/theme';
import { AppText } from './AppText';
import type { IconName } from './Button';

export interface ActionTile {
  label: string;
  hint?: string;
  icon: IconName;
  onPress: () => void;
  /** Colour of the tile; tiles without one take the next colour in turn. */
  swatch?: SwatchName;
  testID?: string;
}

/**
 * Big, labelled shortcuts to the things people do most: white tiles, each
 * with a solid icon badge in its own palette colour. Two per row on phones,
 * four on tablets and the web.
 */
export function ActionTiles({ tiles }: { tiles: readonly ActionTile[] }) {
  const { colors, radii, spacing, minTouchTarget, shadows } = useTheme();
  const { width } = useWindowDimensions();
  const columns = width >= 600 ? 4 : 2;
  const basis = `${100 / columns - 4}%` as const;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
      {tiles.map((t, i) => {
        const swatch = colors.swatches[t.swatch ?? SWATCH_ORDER[i % SWATCH_ORDER.length]!];
        return (
          <Appear key={t.label} index={i} style={{ flexBasis: basis, flexGrow: 1 }}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t.hint ? `${t.label}. ${t.hint}` : t.label}
              onPress={t.onPress}
              testID={t.testID}
              style={({ pressed }) => ({
                flexGrow: 1,
                minHeight: minTouchTarget * 2,
                padding: spacing.lg,
                gap: spacing.sm,
                borderRadius: radii.lg,
                borderCurve: 'continuous',
                backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
                borderWidth: 1,
                borderColor: colors.border,
                boxShadow: shadows.card,
              })}
            >
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: radii.pill,
                  backgroundColor: swatch.solid,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name={t.icon} size={22} color={swatch.onSolid} importantForAccessibility="no" />
              </View>
              <AppText variant="bodyStrong">{t.label}</AppText>
              {t.hint ? (
                <AppText variant="caption" tone="muted">
                  {t.hint}
                </AppText>
              ) : null}
            </PressableScale>
          </Appear>
        );
      })}
    </View>
  );
}
