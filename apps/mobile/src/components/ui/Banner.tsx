import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

type BannerTone = 'info' | 'success' | 'warning' | 'danger';

export function Banner({ tone = 'info', title, message }: { tone?: BannerTone; title: string; message?: string }) {
  const { colors, radii, spacing } = useTheme();
  const map = {
    info: { bg: colors.infoBg, fg: colors.info, icon: 'information-circle-outline' as const },
    success: { bg: colors.successBg, fg: colors.success, icon: 'checkmark-circle-outline' as const },
    warning: { bg: colors.warningBg, fg: colors.warning, icon: 'warning-outline' as const },
    danger: { bg: colors.dangerBg, fg: colors.danger, icon: 'alert-circle-outline' as const },
  }[tone];
  return (
    <View
      accessibilityRole={tone === 'danger' ? 'alert' : 'summary'}
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: 'row',
        gap: spacing.md,
        paddingVertical: spacing.md,
        paddingHorizontal: spacing.lg,
        borderRadius: radii.md,
        borderCurve: 'continuous',
        backgroundColor: map.bg,
      }}
    >
      <Ionicons name={map.icon} size={22} color={map.fg} importantForAccessibility="no" />
      <View style={{ flex: 1, gap: spacing.xxs }}>
        <AppText variant="label" style={{ color: map.fg }}>
          {title}
        </AppText>
        {message ? (
          <AppText variant="caption" style={{ color: map.fg }}>
            {message}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}
