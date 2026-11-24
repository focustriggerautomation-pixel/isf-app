import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { canAssignVisitors, REGISTRATION_CATEGORY_LABELS } from '@isf/shared';
import {
  AppText,
  Banner,
  Button,
  Card,
  CheckInBadge,
  KeyValue,
  RegistrationStatusBadge,
  ResourceView,
  Screen,
} from '@/components/ui';
import { useSession } from '@/features/auth';
import { useRegistration } from '@/features/registrations';
import { useIsOnline } from '@/lib/offline';
import { useCheckIn } from '../hooks/useCheckIn';
import { CheckInResultCard } from './CheckInResultCard';

/** Manual check-in for a visitor found by search (validate status → record arrival). */
export function CheckInDetailScreen() {
  const { registrationId } = useLocalSearchParams<{ registrationId?: string }>();
  const session = useSession();
  const router = useRouter();
  const online = useIsOnline();
  const reg = useRegistration(registrationId ?? null);
  const { state, run } = useCheckIn();

  if (!registrationId) {
    return (
      <Screen title="Check-in" showBack>
        <Banner tone="info" title="Choose a visitor" message="Scan a pass or search first." />
      </Screen>
    );
  }
  return (
    <Screen title="Check-in" showBack>
      <ResourceView resource={reg}>
        {(r) =>
          !r ? (
            <Banner tone="warning" title="Registration not found" />
          ) : (
            <Card>
              <RegistrationStatusBadge status={r.status} />
              <AppText variant="title">{r.fullName}</AppText>
              <KeyValue label="Reference" value={r.referenceCode} />
              <KeyValue label="Category" value={REGISTRATION_CATEGORY_LABELS[r.category]} />
              <CheckInBadge status={r.checkInStatus} />
              {r.status !== 'approved' ? (
                <Banner
                  tone="warning"
                  title="Not approved"
                  message="Only approved registrations can be checked in. Escalate to the organisers."
                />
              ) : null}
              <Button
                label={r.checkInStatus === 'checked_in' ? 'Confirm check-in status' : 'Check in'}
                variant={r.checkInStatus === 'checked_in' ? 'secondary' : 'primary'}
                icon="checkmark-done-outline"
                onPress={() => run({ registrationId: r.id })}
                loading={state.kind === 'working'}
                disabled={!online || r.status !== 'approved'}
                testID="checkin-submit"
              />
              {r.status === 'approved' && canAssignVisitors(session) ? (
                <Button
                  label={r.activeVolunteerId ? 'Change volunteer' : 'Assign volunteer'}
                  variant="secondary"
                  icon="person-add-outline"
                  onPress={() => router.push(`/(desk)/assign?registrationId=${r.id}` as Href)}
                />
              ) : null}
            </Card>
          )
        }
      </ResourceView>
      <CheckInResultCard state={state} />
    </Screen>
  );
}
