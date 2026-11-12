import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { GUTTER, SKY, useTheme } from '@/theme';
import { COMPACT_SKY, TALL_SKY } from './scene';
import { SkyHero, type SkyHeroProps } from './SkyHero';

/** The sheet rises this far over the sky (canvas: sheet at 312 on a 340 sky, 240 on 268). */
const OVERLAP = 28;
/** Clear space under the content for the floating tab bar (canvas "Above the tab bar": 56 + the bar). */
export const TAB_BAR_CLEARANCE = 110;

interface RoleHomeProps extends Omit<SkyHeroProps, 'geometry'> {
  /** `tall` for attendees (visitor, startup, speaker); `compact` for staff, who trade decoration for speed. */
  variant: 'tall' | 'compact';
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
}

/**
 * Every role's first screen (canvas "Home: …" boards): the woven sky with the role's eyebrow and
 * title, and the work on an ivory sheet that rises over it with a grab handle. The sheet holds the
 * one next step first.
 */
export function RoleHome({ variant, children, refreshing = false, onRefresh, testID, ...hero }: RoleHomeProps) {
  const { colors, radii, spacing, shadows } = useTheme();
  const geometry = variant === 'tall' ? TALL_SKY : COMPACT_SKY;
  return (
    <ScrollView
      testID={testID}
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ flexGrow: 1 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={SKY.ivory}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
          />
        ) : undefined
      }
    >
      <SkyHero geometry={geometry} {...hero} />
      <View
        style={[
          styles.sheet,
          {
            marginTop: -OVERLAP,
            backgroundColor: colors.background,
            borderTopLeftRadius: radii.xl,
            borderTopRightRadius: radii.xl,
            boxShadow: shadows.sheet,
            paddingTop: spacing.lg + 2,
            paddingBottom: TAB_BAR_CLEARANCE,
          },
        ]}
      >
        <View aria-hidden style={[styles.handle, { backgroundColor: colors.handle }]} />
        <View style={[styles.column, { paddingHorizontal: GUTTER - 4, gap: spacing.md }]}>{children}</View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  sheet: { flexGrow: 1 },
  handle: { position: 'absolute', top: 10, alignSelf: 'center', width: 36, height: 4, borderRadius: 2 },
  column: { width: '100%', maxWidth: 720, alignSelf: 'center' },
});
