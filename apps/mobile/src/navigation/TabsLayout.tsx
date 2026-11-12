import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import type { Role } from '@isf/shared';
import { AppText } from '@/components/ui/AppText';
import { SKY, useTheme } from '@/theme';
import { ROLE_TABS } from './roles';

/** The floating bar (canvas `.bar`): 14 from the sides, 16 above the bottom, 66 tall, 24 corners. */
export const TAB_BAR = { side: 14, bottom: 16, height: 66, radius: 24, fade: 52 } as const;
/** The pass medal (canvas `.medal`): 58 across, lifted 34 above the bar's top. */
const MEDAL = 58;

/** `#rrggbb` → `rgba(r, g, b, alpha)`. Exported for the test to compute the same value. */
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** The active tab's ember stitch: three short wefts under its label (canvas `.tab.on::after`). */
function Stitch() {
  const { colors } = useTheme();
  return (
    <View testID="tab-bar-active-underline" style={styles.stitch}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ width: 4, height: 2, borderRadius: 1, backgroundColor: colors.ember }} />
      ))}
    </View>
  );
}

/** The pass gets the centre seat because it is what people reach for under pressure. */
function PassMedal({ focused }: { focused: boolean }) {
  const { colors, isDark } = useTheme();
  const ground = isDark ? SKY.ivory : SKY.forest;
  const ink = isDark ? SKY.forest : SKY.ivory;
  return (
    <View
      testID="tab-bar-pass-medal"
      style={{
        width: MEDAL,
        height: MEDAL,
        borderRadius: MEDAL / 2,
        marginTop: -34,
        backgroundColor: ground,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.5,
        borderColor: 'rgba(214, 178, 94, 0.6)',
        boxShadow: [
          `0px 0px 0px 4px ${colors.tabBar}`,
          '0px 0px 0px 5px rgba(214, 178, 94, 0.55)',
          '0px 16px 28px -12px rgba(8, 26, 20, 0.7)',
          focused ? '0px 8px 18px -8px rgba(232, 112, 66, 0.5)' : '0px 0px 0px 0px rgba(0, 0, 0, 0)',
        ].join(', '),
      }}
    >
      <Ionicons name="qr-code-outline" size={23} color={ink} />
    </View>
  );
}

/** The bar's ground: a fade that lets content slip under it, then the frosted pill with a gold hairline. */
function BarBackground({ bottomGap, page: pageColor }: { bottomGap: number; page?: string }) {
  const { colors, isDark, shadows } = useTheme();
  // The fade blends into the page behind: ivory on most screens, forest behind the pass.
  const page = pageColor ?? colors.background;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: -TAB_BAR.side,
          right: -TAB_BAR.side,
          top: -TAB_BAR.fade,
          height: TAB_BAR.fade + TAB_BAR.height + bottomGap,
        }}
      >
        <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 10 10">
          <Defs>
            <LinearGradient id="tab-fade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={page} stopOpacity={0} />
              <Stop offset="0.56" stopColor={page} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="10" height="10" fill="url(#tab-fade)" />
        </Svg>
      </View>
      <View
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          borderRadius: TAB_BAR.radius,
          borderWidth: 1,
          borderColor: colors.tabBarBorder,
          backgroundColor: withAlpha(colors.tabBar, isDark ? 0.8 : 0.86),
          boxShadow: shadows.raised,
        }}
      />
    </View>
  );
}

/**
 * Bottom tabs for a role (canvas "Tab bar"): the bar stays at the bottom, in the thumb's reach, and
 * floats with labels on every tab. Detail screens live beside the (tabs) folder in the group's
 * Stack, so they are pushed on top of the tabs with normal back navigation.
 */
export function RoleTabsLayout({ role, groupRole = role }: { role: Role; groupRole?: Role }) {
  const { colors, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomGap = Math.max(insets.bottom, TAB_BAR.bottom);
  // Roles that share a group (R-08) see only their own tabs; the group's other tab files are hidden.
  const shown = new Set(ROLE_TABS[role].map((t) => t.name));
  const hidden = ROLE_TABS[groupRole].filter((t) => !shown.has(t.name));
  return (
    <Tabs
      safeAreaInsets={{ bottom: 0 }}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.onTabBarActive,
        tabBarInactiveTintColor: colors.tabBarInactive,
        tabBarBackground: () => <BarBackground bottomGap={bottomGap} />,
        tabBarStyle: {
          position: 'absolute',
          left: TAB_BAR.side,
          right: TAB_BAR.side,
          bottom: bottomGap,
          height: TAB_BAR.height,
          paddingTop: 0,
          paddingBottom: 0,
          paddingHorizontal: 6,
          borderTopWidth: 0,
          backgroundColor: 'transparent',
          elevation: 0,
          overflow: 'visible',
        },
        tabBarItemStyle: { minHeight: 48, paddingTop: 8, paddingBottom: 6 },
      }}
    >
      {ROLE_TABS[role].map((t) => {
        const medal = t.name === 'pass';
        return (
          <Tabs.Screen
            key={t.name}
            name={t.name}
            options={{
              title: t.title,
              tabBarAccessibilityLabel: t.title,
              ...(medal ? { tabBarBackground: () => <BarBackground bottomGap={bottomGap} page={SKY.forest} /> } : null),
              tabBarIcon: ({ color, focused }) =>
                medal ? <PassMedal focused={focused} /> : <Ionicons name={t.icon} color={color as string} size={21} />,
              tabBarLabel: ({ color, focused }) => (
                <View style={{ alignItems: 'center' }}>
                  <AppText
                    numberOfLines={1}
                    style={[
                      typography.badge,
                      {
                        color: color as string,
                        fontSize: 11,
                        lineHeight: 14,
                        letterSpacing: 0.2,
                        marginTop: medal ? 2 : 3,
                      },
                    ]}
                  >
                    {t.title}
                  </AppText>
                  {focused ? <Stitch /> : <View style={styles.stitchSpace} />}
                </View>
              ),
            }}
          />
        );
      })}
      {hidden.map((t) => (
        <Tabs.Screen key={t.name} name={t.name} options={{ href: null }} />
      ))}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  stitch: { flexDirection: 'row', gap: 3, marginTop: 3, height: 2 },
  stitchSpace: { height: 2, marginTop: 3 },
});
