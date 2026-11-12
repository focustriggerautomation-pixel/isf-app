import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { PressableScale } from './motion';
import { useTheme, type SwatchName } from '@/theme';
import { AppText } from './AppText';
import type { IconName } from './Button';

interface ListRowProps {
  title: string;
  subtitle?: string | null;
  meta?: string | null;
  icon?: IconName;
  /** Colour of the icon well (a soft tint with the icon in that colour); green when unset. */
  swatch?: SwatchName;
  right?: ReactNode;
  onPress?: () => void;
  accessibilityHint?: string;
  testID?: string;
}

export function ListRow({
  title,
  subtitle,
  meta,
  icon,
  swatch,
  right,
  onPress,
  accessibilityHint,
  testID,
}: ListRowProps) {
  const { colors, radii, spacing, minTouchTarget, shadows } = useTheme();
  const well = swatch
    ? { bg: colors.swatches[swatch].tint, fg: colors.swatches[swatch].ink }
    : { bg: colors.primarySoft, fg: colors.primary };
  const content = (
    <>
      {icon ? (
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: radii.pill,
            backgroundColor: well.bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={icon} size={20} color={well.fg} importantForAccessibility="no" />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: spacing.xxs }}>
        <AppText variant="bodyStrong">{title}</AppText>
        {subtitle ? <AppText tone="muted">{subtitle}</AppText> : null}
        {meta ? (
          <AppText variant="caption" tone="muted">
            {meta}
          </AppText>
        ) : null}
      </View>
      {right}
      {onPress ? (
        <Ionicons name="chevron-forward" size={20} color={colors.textMuted} importantForAccessibility="no" />
      ) : null}
    </>
  );
  const style: ViewStyle = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: minTouchTarget + 16,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.border,
    boxShadow: shadows.card,
  };
  if (!onPress)
    return (
      <View style={style} testID={testID}>
        {content}
      </View>
    );
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={[title, subtitle, meta].filter(Boolean).join(', ')}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [style, pressed && { backgroundColor: colors.surfaceAlt }]}
    >
      {content}
    </PressableScale>
  );
}
