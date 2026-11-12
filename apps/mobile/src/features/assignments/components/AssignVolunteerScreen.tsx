import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { TEAMS } from '@isf/shared';
import { AppText, Banner, ListRow, ReasonDialog, ResourceView, Screen, TextField, notify } from '@/components/ui';
import { useRegistration } from '@/features/registrations';
import { toUserMessage } from '@/lib/errors';
import { useIsOnline } from '@/lib/offline';
import { useHosts, useRegistrationAssignments } from '../hooks/useAssignments';
import { assignmentsRepository } from '../repository';

const teamName = (id: string) => TEAMS.find((t) => t.id === id)?.name ?? id;

/** Assign or reassign a visitor's volunteer (desk with permission, Super Admin). Online only. */
export function AssignVolunteerScreen() {
  const { registrationId } = useLocalSearchParams<{ registrationId?: string }>();
  const router = useRouter();
  const online = useIsOnline();
  const reg = useRegistration(registrationId ?? null);
  const assignments = useRegistrationAssignments(registrationId ?? null);
  const hosts = useHosts();
  const [filter, setFilter] = useState('');
  const [pending, setPending] = useState<{ uid: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const active = useMemo(() => assignments.data?.find((a) => a.status === 'active') ?? null, [assignments.data]);

  if (!registrationId) {
    return (
      <Screen title="Assign volunteer" showBack>
        <Banner
          tone="info"
          title="Choose a visitor first"
          message="Search or scan a visitor, then choose Assign volunteer."
        />
      </Screen>
    );
  }

  const confirm = async (reason: string) => {
    if (!pending) return;
    setBusy(true);
    try {
      if (active) {
        await assignmentsRepository.reassign({
          registrationId,
          volunteerUserId: pending.uid,
          reason,
          expectedAssignmentId: active.id,
        });
      } else {
        await assignmentsRepository.assign({ registrationId, volunteerUserId: pending.uid, reason: reason || null });
      }
      setPending(null);
      notify('Volunteer assigned', `${pending.name} will see this visitor in their app.`);
      router.back();
    } catch (e) {
      notify('Could not assign', toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title={active ? 'Change volunteer' : 'Assign volunteer'} showBack>
      {!online ? <Banner tone="warning" title="You are offline" message="Assignments need a connection." /> : null}
      <AppText variant="heading">{reg.data?.fullName ?? 'Visitor'}</AppText>
      {active ? (
        <AppText tone="muted">Currently: {active.volunteerName}. The previous assignment is kept in history.</AppText>
      ) : null}
      <TextField label="Filter volunteers" value={filter} onChangeText={setFilter} />
      <ResourceView resource={hosts} isEmpty={(h) => h.length === 0} empty={{ title: 'No volunteers available' }}>
        {(list) =>
          list
            .filter((h) => !filter || h.displayName.toLowerCase().includes(filter.toLowerCase()))
            .map((h) => (
              <ListRow
                key={h.uid}
                title={h.displayName}
                subtitle={h.teamIds.map(teamName).join(', ') || 'No team yet'}
                meta={h.role === 'lead' ? 'Team Lead' : 'Volunteer'}
                icon={active?.volunteerUserId === h.uid ? 'checkmark-circle' : 'person-outline'}
                onPress={
                  online && active?.volunteerUserId !== h.uid
                    ? () => setPending({ uid: h.uid, name: h.displayName })
                    : undefined
                }
              />
            ))
        }
      </ResourceView>
      <ReasonDialog
        visible={pending !== null}
        title={`${active ? 'Reassign to' : 'Assign'} ${pending?.name ?? ''}?`}
        message="The visitor and volunteer are notified."
        confirmLabel={active ? 'Reassign' : 'Assign'}
        required={!!active}
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={confirm}
      />
    </Screen>
  );
}
