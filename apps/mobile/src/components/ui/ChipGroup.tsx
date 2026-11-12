import { ScrollView } from 'react-native';
import { PressableScale } from './motion';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

interface ChipOption<T extends string> {
  value: T;
  label: string;
}

interface ChipGroupProps<T extends string> {
  options: readonly ChipOption<T>[];
  selected: readonly T[];
  onToggle: (value: T) => void;
  accessibilityLabel: string;
}

/** Horizontally scrolling filter/selection chips; the selected chip is tinted green with a green outline. */
export function ChipGroup<T extends string>({ options, selected, onToggle, accessibilityLabel }: ChipGroupProps<T>) {
  const { colors, fonts, radii, spacing, minTouchTarget } = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={accessibilityLabel}
      contentContainerStyle={{ gap: spacing.sm }}
    >
      {options.map((opt) => {
        const isOn = selected.includes(opt.value);
        return (
          <PressableScale
            key={opt.value}
            accessibilityRole="button"
            accessibilityState={{ selected: isOn }}
            accessibilityLabel={opt.label}
            onPress={() => {
              haptics.select();
              onToggle(opt.value);
            }}
            style={({ pressed }) => ({
              minHeight: minTouchTarget - 8,
              justifyContent: 'center',
              paddingHorizontal: spacing.lg,
              borderRadius: radii.pill,
              borderWidth: 1,
              borderColor: isOn ? colors.primary : colors.border,
              backgroundColor: isOn ? colors.primarySoft : pressed ? colors.surfaceAlt : colors.surface,
            })}
          >
            <AppText
              variant="label"
              style={isOn ? { color: colors.primary, fontFamily: fonts.sansBold } : { color: colors.textBody }}
            >
              {opt.label}
            </AppText>
          </PressableScale>
        );
      })}
    </ScrollView>
  );
}
