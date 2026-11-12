import { View } from 'react-native';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

export type BadgeTone = 'neutral' | 'info' | 'brand' | 'success' | 'warning' | 'danger' | 'accent';

/** "IN PROGRESS" → "In progress", "3 OPEN" → "3 open": sentence case reads faster than capitals. */
const readable = (label: string) =>
  /[A-Z]{2}/.test(label) && label === label.toUpperCase()
    ? label.toLowerCase().replace(/^[a-z]/, (c) => c.toUpperCase())
    : label;

export function Badge({ label, tone = 'neutral', testID }: { label: string; tone?: BadgeTone; testID?: string }) {
  const { colors, radii, spacing } = useTheme();
  const map = {
    neutral: { bg: colors.neutralBg, fg: colors.textBody },
    info: { bg: colors.infoBg, fg: colors.info },
    brand: { bg: colors.primarySoft, fg: colors.primary },
    success: { bg: colors.successBg, fg: colors.success },
    warning: { bg: colors.warningBg, fg: colors.warning },
    danger: { bg: colors.dangerBg, fg: colors.danger },
    accent: { bg: colors.accentSoft, fg: colors.ctaPressed },
  }[tone];
  return (
    <View
      testID={testID}
      accessibilityRole="text"
      style={{
        alignSelf: 'flex-start',
        backgroundColor: map.bg,
        borderRadius: radii.pill,
        // The website's badges: a tinted pill with a faint outline in the text colour.
        borderWidth: 1,
        borderColor: `${map.fg}4D`,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.xs,
      }}
    >
      <AppText variant="badge" style={{ color: map.fg }}>
        {readable(label)}
      </AppText>
    </View>
  );
}
