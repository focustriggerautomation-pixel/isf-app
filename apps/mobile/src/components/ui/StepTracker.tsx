import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import { SWATCH_ORDER, useTheme } from '@/theme';
import { AppText } from './AppText';

interface StepTrackerProps {
  steps: readonly string[];
  /** Index of the step in progress; `steps.length` means every step is done. */
  current: number;
}

/**
 * "Where am I?" progress line for multi-step processes (registration,
 * tasks). Each step has its own warm colour: done steps are filled and
 * ticked, the current step is filled with a soft halo, later steps are
 * outlined. Steps share the width, so it fits any screen.
 */
export function StepTracker({ steps, current }: StepTrackerProps) {
  const { colors, radii, spacing, fonts } = useTheme();
  const DOT = 28;
  const HALO = 6;
  const swatchOf = (i: number) => colors.swatches[SWATCH_ORDER[i % SWATCH_ORDER.length]!];
  const label =
    current >= steps.length
      ? `All ${steps.length} steps done`
      : `Step ${current + 1} of ${steps.length}: ${steps[current]}`;
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} style={{ flexDirection: 'row' }}>
      {steps.map((step, i) => {
        const done = i < current;
        const active = i === current;
        const swatch = swatchOf(i);
        return (
          <View key={step} style={{ flex: 1, alignItems: 'center', gap: spacing.xs }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' }}>
              <View
                style={{
                  flex: 1,
                  height: 3,
                  borderRadius: 2,
                  backgroundColor: i === 0 ? 'transparent' : i <= current ? swatchOf(i - 1).solid : colors.border,
                }}
              />
              <View
                style={{
                  width: DOT + HALO,
                  height: DOT + HALO,
                  borderRadius: radii.pill,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: active ? swatch.tint : 'transparent',
                }}
              >
                <View
                  style={{
                    width: DOT,
                    height: DOT,
                    borderRadius: radii.pill,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: done || active ? swatch.solid : colors.surface,
                    borderWidth: done || active ? 0 : 1.5,
                    borderColor: colors.border,
                  }}
                >
                  {done ? (
                    <Ionicons name="checkmark" size={16} color={swatch.onSolid} />
                  ) : (
                    <AppText variant="badge" style={{ color: active ? swatch.onSolid : colors.textMuted }}>
                      {i + 1}
                    </AppText>
                  )}
                </View>
              </View>
              <View
                style={{
                  flex: 1,
                  height: 3,
                  borderRadius: 2,
                  backgroundColor: i === steps.length - 1 ? 'transparent' : i < current ? swatch.solid : colors.border,
                }}
              />
            </View>
            <AppText
              variant="caption"
              center
              numberOfLines={2}
              tone={active ? 'default' : 'muted'}
              style={active ? { fontFamily: fonts.sansBold } : undefined}
            >
              {step}
            </AppText>
          </View>
        );
      })}
    </View>
  );
}
