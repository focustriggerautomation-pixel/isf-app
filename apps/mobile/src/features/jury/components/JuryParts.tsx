import { Ionicons } from '@expo/vector-icons';
import { JURY_ROUND_STATUS_LABELS, JURY_SCORE_STATUS_LABELS, type JuryRoundStatus } from '@isf/shared';
import { TextInput, View } from 'react-native';
import { AppText, Badge, PressableScale, type BadgeTone } from '@/components/ui';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';
import type { JurorEntryState } from '../models';

const ROUND_TONE: Record<JuryRoundStatus, BadgeTone> = { draft: 'neutral', open: 'success', closed: 'info' };

export function RoundStatusBadge({ status }: { status: JuryRoundStatus }) {
  return <Badge label={JURY_ROUND_STATUS_LABELS[status]} tone={ROUND_TONE[status]} />;
}

const ENTRY_STATE: Record<JurorEntryState, { label: string; tone: BadgeTone }> = {
  not_started: { label: 'To score', tone: 'neutral' },
  draft: { label: JURY_SCORE_STATUS_LABELS.draft, tone: 'warning' },
  submitted: { label: JURY_SCORE_STATUS_LABELS.submitted, tone: 'success' },
  conflict: { label: JURY_SCORE_STATUS_LABELS.conflict, tone: 'info' },
};

export function EntryStateBadge({ state }: { state: JurorEntryState }) {
  return <Badge label={ENTRY_STATE[state].label} tone={ENTRY_STATE[state].tone} />;
}

/** A thin progress bar with its value announced to screen readers. */
export function ProgressBar({ value, label }: { value: number; label: string }) {
  const { colors, radii } = useTheme();
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={{ height: 8, borderRadius: radii.pill, backgroundColor: colors.neutralBg, overflow: 'hidden' }}
    >
      <View
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: `${pct}%`,
          borderRadius: radii.pill,
          backgroundColor: colors.success,
        }}
      />
    </View>
  );
}

/** A total out of 100 for display: "64.5", "73.75" or "—" when there is none. */
export const formatTotal = (n: number | null) => (n === null ? '—' : String(Math.round(n * 100) / 100));

interface MarkPickerProps {
  label: string;
  max: number;
  value: number | undefined;
  onChange: (value: number) => void;
  disabled?: boolean;
}

/**
 * Pick a whole-number mark from 0 to `max`. Up to 10 the marks are tappable
 * circles (one tap, no typing); larger scales use − / + and a number field.
 */
export function MarkPicker({ label, max, value, onChange, disabled }: MarkPickerProps) {
  const { colors, radii, spacing, minTouchTarget, fonts } = useTheme();
  if (max <= 10) {
    // Canvas "Jury: evaluation": the marks are knots on a thread; the thread is woven in ember up
    // to the mark given, which sits as a larger knot. Every knot is its own labelled radio.
    return (
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={{ height: minTouchTarget, justifyContent: 'center' }}
      >
        <View style={{ position: 'absolute', left: 12, right: 12, height: 1.5, backgroundColor: colors.handle }} />
        {value !== undefined && value > 0 ? (
          <View
            style={{
              position: 'absolute',
              left: 12,
              width: `${(value / max) * 100}%`,
              maxWidth: '96%',
              height: 2,
              backgroundColor: colors.ember,
            }}
          />
        ) : null}
        <View style={{ flexDirection: 'row' }}>
          {Array.from({ length: max + 1 }, (_, mark) => {
            const on = value === mark;
            const filled = value !== undefined && mark <= value;
            const size = on ? 16 : 9;
            return (
              <PressableScale
                key={mark}
                accessibilityRole="radio"
                accessibilityLabel={`${mark} out of ${max}`}
                accessibilityState={{ selected: on, disabled }}
                disabled={disabled}
                scaleTo={0.9}
                onPress={() => {
                  haptics.select();
                  onChange(mark);
                }}
                style={{
                  flex: 1,
                  height: minTouchTarget,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: disabled && !on ? 0.6 : 1,
                }}
              >
                <View
                  style={{
                    width: size,
                    height: size,
                    transform: [{ rotate: '45deg' }],
                    backgroundColor: filled ? colors.ember : colors.background,
                    borderWidth: filled ? 0 : 1.4,
                    borderColor: colors.knot,
                    boxShadow: on ? '0px 0px 0px 4px rgba(232, 112, 66, 0.22)' : undefined,
                  }}
                />
              </PressableScale>
            );
          })}
        </View>
      </View>
    );
  }
  const step = (delta: number) => onChange(Math.min(max, Math.max(0, (value ?? 0) + delta)));
  const stepButton = (icon: 'remove' | 'add', delta: number, a11y: string) => (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={a11y}
      disabled={disabled}
      onPress={() => step(delta)}
      style={({ pressed }) => ({
        width: minTouchTarget,
        height: minTouchTarget,
        borderRadius: radii.pill,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
        opacity: disabled ? 0.5 : 1,
      })}
    >
      <Ionicons name={icon} size={22} color={colors.primary} />
    </PressableScale>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      {stepButton('remove', -1, `Lower ${label}`)}
      <TextInput
        accessibilityLabel={`${label}, out of ${max}`}
        editable={!disabled}
        keyboardType="number-pad"
        value={value === undefined ? '' : String(value)}
        placeholder="0"
        placeholderTextColor={colors.textMuted}
        onChangeText={(t) => {
          const n = Number.parseInt(t.replace(/[^0-9]/g, ''), 10);
          if (!Number.isNaN(n)) onChange(Math.min(max, n));
        }}
        style={{
          minWidth: 72,
          minHeight: minTouchTarget,
          textAlign: 'center',
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: radii.sm,
          backgroundColor: colors.surface,
          color: colors.text,
          fontFamily: fonts.sansBold,
          fontSize: 18,
        }}
      />
      {stepButton('add', 1, `Raise ${label}`)}
      <AppText tone="muted">out of {max}</AppText>
    </View>
  );
}
