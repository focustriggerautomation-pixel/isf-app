import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

export function SectionHeader({ title, right, subtitle }: { title: string; subtitle?: string; right?: ReactNode }) {
  const { colors, radii, spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, marginTop: spacing.md }}>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          {/* The event's gold as a small marker: sections read as part of one designed whole. */}
          <View
            accessibilityElementsHidden
            importantForAccessibility="no"
            style={{ width: 4, height: 18, borderRadius: radii.pill, backgroundColor: colors.accent }}
          />
          <AppText variant="heading" style={{ flexShrink: 1 }}>
            {title}
          </AppText>
        </View>
        {subtitle ? (
          <AppText variant="caption" tone="muted">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right}
    </View>
  );
}
