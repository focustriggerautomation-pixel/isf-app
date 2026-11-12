import { useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { TEAMS } from '@isf/shared';
import { AppText, Banner, Button, ChipGroup, ListRow, ResourceView, Screen } from '@/components/ui';
import { useSession } from '@/features/auth';
import { useTeamMembers } from '@/features/teams';
import { toUserMessage } from '@/lib/errors';
import { useRecordAttendance, useTeamAttendance, useTeamShifts } from '../hooks/useShifts';
import type { ShiftModel } from '../models';
import { ShiftCard } from './ShiftCard';

/** Team Lead: schedule shifts and record attendance for the team (§3.5). */
export function TeamShiftsScreen() {
  const session = useSession();
  const router = useRouter();
  const teams = session.scope.leadTeamIds;
  // Derived, not seeded: the session scope may arrive after the first render.
  const [picked, setTeamId] = useState<string | null>(null);
  const teamId = picked && teams.includes(picked) ? picked : (teams[0] ?? null);
  const shifts = useTeamShifts(teamId);
  const attendance = useTeamAttendance(teamId);
  const members = useTeamMembers(teamId);
  const record = useRecordAttendance();
  const [error, setError] = useState<string | null>(null);
  const names = useMemo(() => new Map((members.data ?? []).map((m) => [m.uid, m.displayName])), [members.data]);
  const statusOf = (shiftId: string, uid: string) =>
    attendance.data?.find((a) => a.shiftId === shiftId && a.userId === uid)?.status ?? null;

  const mark = async (shift: ShiftModel, uid: string, action: 'check_in' | 'mark_absent') => {
    setError(null);
    try {
      await record(shift, action, uid);
    } catch (e) {
      setError(toUserMessage(e));
    }
  };

  return (
    <Screen title="Team shifts" subtitle="Times in IST" onRefresh={shifts.refresh}>
      {teams.length > 1 ? (
        <ChipGroup
          options={teams.map((t) => ({ value: t, label: TEAMS.find((x) => x.id === t)?.name ?? t }))}
          selected={teamId ? [teamId] : []}
          onToggle={setTeamId}
          accessibilityLabel="Team"
        />
      ) : null}
      {teamId ? (
        <Button
          label="New shift"
          icon="add-circle-outline"
          onPress={() => router.push(`/(lead)/shift-form?teamId=${teamId}` as Href)}
        />
      ) : (
        <AppText tone="muted">You do not lead a team yet.</AppText>
      )}
      {error ? <Banner tone="danger" title="Could not record attendance" message={error} /> : null}
      <ResourceView
        resource={shifts}
        isEmpty={(l) => l.length === 0}
        empty={{ icon: 'time-outline', title: 'No shifts scheduled' }}
      >
        {(list) =>
          list.map((s) => (
            <ShiftCard key={s.id} shift={s}>
              {s.assigneeIds.map((uid) => {
                const st = statusOf(s.id, uid);
                return (
                  <ListRow
                    key={uid}
                    title={names.get(uid) ?? 'Team member'}
                    subtitle={st ? st.replace('_', ' ') : 'Not recorded'}
                    right={
                      !st && s.status === 'scheduled' ? (
                        <>
                          <Button
                            label="Present"
                            variant="ghost"
                            fullWidth={false}
                            onPress={() => mark(s, uid, 'check_in')}
                          />
                          <Button
                            label="Absent"
                            variant="ghost"
                            fullWidth={false}
                            onPress={() => mark(s, uid, 'mark_absent')}
                          />
                        </>
                      ) : null
                    }
                  />
                );
              })}
              <Button
                label="Edit shift"
                variant="ghost"
                onPress={() => router.push(`/(lead)/shift-form?teamId=${s.teamId}&id=${s.id}` as Href)}
              />
            </ShiftCard>
          ))
        }
      </ResourceView>
    </Screen>
  );
}
