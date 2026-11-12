import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import { REGISTRATION_CATEGORY_LABELS } from '@isf/shared';
import { SheetCard } from '@/components/home';
import { Appear, AppText, Banner } from '@/components/ui';
import { formatDateTime, formatTime } from '@/lib/time';
import { useTheme } from '@/theme';
import type { CheckInState } from '../hooks/useCheckIn';

type Verdict = 'in' | 'already' | 'refused';

/** The big verdict (canvas "Desk: scan result"): a shape, a colour and a word, readable at arm's length. */
function VerdictMark({ verdict }: { verdict: Verdict }) {
  const { colors } = useTheme();
  const tone = { in: colors.success, already: colors.warning, refused: colors.danger }[verdict];
  const halo = { in: colors.successBg, already: colors.warningBg, refused: colors.dangerBg }[verdict];
  const icon = { in: 'checkmark', already: 'time-outline', refused: 'close' }[verdict] as 'checkmark';
  return (
    <View
      style={{
        width: 52,
        height: 52,
        borderRadius: 26,
        backgroundColor: tone,
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: `0px 0px 0px 5px ${halo}`,
      }}
    >
      <Ionicons name={icon} size={26} color={colors.surface} />
    </View>
  );
}

function Cell({ label, value, emphasis }: { label: string; value: string | null; emphasis?: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        flexBasis: '47%',
        flexGrow: 1,
        paddingVertical: 10,
        borderTopWidth: 1,
        borderColor: colors.border,
        gap: 2,
      }}
    >
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant="label" style={emphasis ? { color: colors.warning, fontFamily: 'Inter_700Bold' } : undefined}>
        {value ?? '—'}
      </AppText>
    </View>
  );
}

/** Confirmation or clear error after a scan (§3.4 "show confirmation/error"). */
export function CheckInResultCard({ state }: { state: CheckInState }) {
  const { colors, spacing } = useTheme();
  if (state.kind === 'error') {
    return (
      <Appear>
        <SheetCard style={{ gap: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <VerdictMark verdict="refused" />
            <AppText variant="heading" style={{ color: colors.danger, fontSize: 20, lineHeight: 26 }}>
              Not checked in
            </AppText>
          </View>
          <AppText>{state.message}</AppText>
        </SheetCard>
      </Appear>
    );
  }
  if (state.kind !== 'done') return null;
  const { response } = state;
  const r = response.registration;
  const already = response.outcome === 'already_checked_in';
  return (
    <Appear>
      <SheetCard style={{ gap: spacing.sm }}>
        <View testID="checkin-result" style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <VerdictMark verdict={already ? 'already' : 'in'} />
            <View style={{ flex: 1 }}>
              <AppText
                variant="heading"
                accessibilityRole="header"
                style={{
                  color: already ? colors.warning : colors.success,
                  fontSize: 21,
                  lineHeight: 27,
                  fontFamily: 'Inter_700Bold',
                }}
              >
                {already ? 'Already checked in' : 'Checked in'}
              </AppText>
              <AppText variant="caption" tone="muted">
                {already
                  ? `First checked in ${formatDateTime(response.checkedInAt)}${response.checkedInByName ? ` by ${response.checkedInByName}` : ''}. No new check-in was recorded.`
                  : `Just now, ${formatTime(response.checkedInAt)}`}
              </AppText>
            </View>
            <View
              style={{
                paddingHorizontal: 10,
                height: 28,
                borderRadius: 14,
                backgroundColor: colors.surfaceAlt,
                justifyContent: 'center',
              }}
            >
              <AppText variant="badge">{REGISTRATION_CATEGORY_LABELS[r.category]}</AppText>
            </View>
          </View>
          <AppText variant="title" style={{ fontSize: 30, lineHeight: 36 }}>
            {r.fullName}
          </AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg }}>
            <Cell label="Reference" value={r.referenceCode} />
            <Cell label="Organisation" value={r.organisation} />
            <Cell label="Phone (last 4)" value={r.phoneLast4 ? `•••• ${r.phoneLast4}` : null} />
            <Cell label="Volunteer" value={r.volunteerName ?? 'Not assigned yet'} emphasis={!r.volunteerName} />
          </View>
          {r.pickupRequired ? (
            <Banner tone="info" title="Pickup requested" message="Check with Transport & Logistics." />
          ) : null}
        </View>
      </SheetCard>
    </Appear>
  );
}
