import { useRouter, type Href } from 'expo-router';
import { View } from 'react-native';
import { REGISTRATION_CATEGORY_LABELS, type RegistrationStatus } from '@isf/shared';
import { JourneyThread, KnotRow, SheetCard, SheetSection, type ThreadStep } from '@/components/home';
import { AppText, Button, RegistrationStatusBadge, ResourceView } from '@/components/ui';
import { dayMonth } from '@/features/schedule/eventMoment';
import { useSession } from '@/features/auth';
import { useEventInfo } from '@/features/schedule';
import { useTheme } from '@/theme';
import { useClaimByEmail, useMyRegistration, type ClaimState } from '../hooks/useRegistrations';
import type { RegistrationModel } from '../models';

const EXPLAIN: Record<RegistrationStatus, string> = {
  draft: 'Your registration is saved but not submitted yet.',
  submitted: 'Received. Event staff will review it — registering does not mean approval.',
  under_review: 'Event staff are reviewing your registration.',
  approved: 'You are approved. Show your pass at the registration desk.',
  rejected: 'Your registration was not approved.',
  waitlisted: 'You are on the waitlist. We will notify you if a place opens.',
  cancelled: 'This registration has been cancelled.',
};

/** The visitor's way in: register, staff review, pass ready, checked in at the desk. */
const STEP_LABELS = [
  'Registration submitted',
  'Approved by event staff',
  'Your pass is ready',
  'Checked in at the desk',
];
/** The finished thread, in a row (canvas "You're in"). */
export const KNOT_LABELS = ['Submitted', 'Approved', 'Pass ready', 'Checked in'] as const;

const date = (iso: string | null) => (iso ? dayMonth(iso) : null);

/** The thread for a registration that is still on its way in. */
function stepsFor(
  r: RegistrationModel,
  arrival: string | null,
  actions: { openPass: () => void; edit: () => void },
): ThreadStep[] {
  const submitted: ThreadStep = { label: STEP_LABELS[0]!, detail: date(r.createdAt), state: 'done' };
  const checkIn: ThreadStep = { label: STEP_LABELS[3]!, detail: 'Happens when you arrive', state: 'todo' };
  if (r.status === 'draft') {
    return [
      {
        label: 'Finish your registration',
        body: EXPLAIN.draft,
        state: 'current',
        action: <Button variant="open" label="Continue registration" onPress={actions.edit} />,
      },
      { label: STEP_LABELS[1]!, state: 'todo' },
      { label: STEP_LABELS[2]!, state: 'todo' },
      checkIn,
    ];
  }
  if (r.status === 'approved') {
    return [
      submitted,
      { label: STEP_LABELS[1]!, detail: date(r.statusUpdatedAt), state: 'done' },
      {
        label: STEP_LABELS[2]!,
        body: arrival
          ? `Show its QR code at the registration desk when you arrive on ${arrival}.`
          : 'Show its QR code at the registration desk when you arrive.',
        state: 'current',
        action: <Button variant="open" label="Open pass" onPress={actions.openPass} />,
      },
      checkIn,
    ];
  }
  // Submitted, under review or waitlisted: staff are deciding.
  return [
    submitted,
    {
      label: r.status === 'waitlisted' ? 'On the waitlist' : 'Staff review',
      body: EXPLAIN[r.status],
      state: 'current',
    },
    { label: STEP_LABELS[2]!, state: 'todo' },
    checkIn,
  ];
}

/**
 * Visitor's (and startup's) way in (canvas "Your way in"): the journey thread with one next step.
 * Editing and cancelling live on the registration screen behind "Update my details".
 */
export function RegistrationStatusCard() {
  const reg = useMyRegistration();
  const claim = useClaimByEmail(reg);
  const { email } = useSession();
  const info = useEventInfo();
  const router = useRouter();
  const { spacing } = useTheme();
  const edit = () => router.push('/(visitor)/register-event' as Href);
  const openPass = () => router.push('/(visitor)/pass' as Href);
  const firstDay = info.data?.startDate ? dayMonth(`${info.data.startDate}T12:00:00+05:30`) : null;
  return (
    <ResourceView resource={reg} loadingLabel="Loading your registration…">
      {(r) => {
        if (!r) {
          return (
            <View testID="registration-card">
              <SheetSection title="Your way in" right="Step 1 of 4">
                <JourneyThread
                  steps={[
                    {
                      label: 'Find your registration',
                      body: claimBody(claim.state, email),
                      state: 'current',
                      action: (
                        <View style={{ gap: spacing.xs }}>
                          <Button
                            variant="open"
                            label="Check again"
                            onPress={claim.check}
                            loading={claim.state.kind === 'checking'}
                            testID="claim-check-again"
                          />
                          <Button
                            label="Have a reference code? Link it"
                            variant="ghost"
                            icon="link-outline"
                            onPress={() => router.push('/(visitor)/link-registration' as Href)}
                          />
                        </View>
                      ),
                    },
                    { label: STEP_LABELS[1]!, state: 'todo' },
                    { label: STEP_LABELS[2]!, state: 'todo' },
                    { label: STEP_LABELS[3]!, detail: 'Happens when you arrive', state: 'todo' },
                  ]}
                />
              </SheetSection>
            </View>
          );
        }
        if (r.status === 'approved' && r.checkInStatus === 'checked_in') {
          return (
            <View testID="registration-card">
              <KnotRow title="You're in. Welcome to the Jathara." labels={KNOT_LABELS} caption="4 OF 4" />
            </View>
          );
        }
        if (r.status === 'rejected' || r.status === 'cancelled') {
          return (
            <SheetCard>
              <View testID="registration-card" style={{ gap: spacing.sm }}>
                <RegistrationStatusBadge status={r.status} />
                <AppText variant="person">{r.fullName}</AppText>
                <AppText tone="muted">
                  {REGISTRATION_CATEGORY_LABELS[r.category]} · Ref {r.referenceCode}
                </AppText>
                <AppText>{EXPLAIN[r.status]}</AppText>
                {r.statusReason ? <AppText tone="muted">Reason: {r.statusReason}</AppText> : null}
              </View>
            </SheetCard>
          );
        }
        const steps = stepsFor(r, firstDay, { openPass, edit });
        const current = steps.findIndex((s) => s.state === 'current') + 1;
        const editable = r.status !== 'draft';
        return (
          <View testID="registration-card" style={{ gap: spacing.xs }}>
            <SheetSection title="Your way in" right={`Step ${current} of 4`}>
              <JourneyThread steps={steps} />
            </SheetSection>
            {editable ? (
              <Button
                label={`Update my details · Ref ${r.referenceCode}`}
                variant="ghost"
                icon="create-outline"
                onPress={edit}
              />
            ) : null}
          </View>
        );
      }}
    </ResourceView>
  );
}

/** What the first step says while the app looks for, or has not found, the person's registration. */
export function claimBody(state: ClaimState, email: string): string {
  if (state.kind === 'checking') return `Looking for the registration made with ${email}…`;
  if (state.kind === 'error') return state.message;
  return `You register through the event's Google Form. Once event staff import and approve your registration, it appears here with your pass. Sign in with the e-mail you used on the form (${email}).`;
}
