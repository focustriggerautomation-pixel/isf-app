import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { type TeamId } from '@isf/shared';
import {
  AppText,
  Badge,
  Banner,
  Button,
  Card,
  ChipGroup,
  ListRow,
  ReasonDialog,
  ResourceView,
  Screen,
  SectionHeader,
  TextField,
  confirmAction,
  Toggle,
} from '@/components/ui';
import { tasksRepository } from '@/features/tasks';
import { teamsRepository, useAllTeams, useStaffByRole, useTeam, type TeamModel } from '@/features/teams';
import { toUserMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/time';
import { useTheme } from '@/theme';
import { useAuditLog } from '../hooks/useAdmin';
import { ImportTeamsCard } from './ImportTeamsCard';

/** Super Admin: the eight operational teams (§9.2, §10.3). */
export function TeamsAdminScreen() {
  const router = useRouter();
  const teams = useAllTeams();
  return (
    <Screen title="Teams" subtitle="Leads, faculty coordinators and members" showBack onRefresh={teams.refresh}>
      <ImportTeamsCard />
      <ResourceView
        resource={teams}
        isEmpty={(l) => l.length === 0}
        empty={{ title: 'No teams yet', message: 'Import the team list above to create them.' }}
      >
        {(list) =>
          list.map((t) => (
            <ListRow
              key={t.id}
              title={t.name}
              subtitle={`${t.memberUserIds.length} members · ${t.leadUserIds.length} lead(s) · ${
                t.facultyCoordinatorIds.length ? 'coordinator set' : 'no coordinator'
              }`}
              meta={t.status === 'inactive' ? 'Inactive' : null}
              icon="people-circle-outline"
              onPress={() => router.push(`/(admin)/team/${t.id}` as Href)}
            />
          ))
        }
      </ResourceView>
    </Screen>
  );
}

function Settings({ team, onSaved }: { team: TeamModel; onSaved: (message: string) => void }) {
  const { spacing } = useTheme();
  const [description, setDescription] = useState(team.description);
  const [active, setActive] = useState(team.status === 'active');
  const [leadsApprove, setLeadsApprove] = useState(team.leadsCanApproveTasks);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed =
    description !== team.description ||
    active !== (team.status === 'active') ||
    leadsApprove !== team.leadsCanApproveTasks;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await teamsRepository.update({
        teamId: team.id as TeamId,
        description,
        status: active ? 'active' : 'inactive',
        settings: { leadsCanApproveTasks: leadsApprove },
      });
      onSaved('Team settings saved.');
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <AppText variant="heading">Settings</AppText>
      {error ? <Banner tone="danger" title="Not saved" message={error} /> : null}
      <TextField label="Description" value={description} onChangeText={setDescription} multiline />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <AppText style={{ flex: 1 }}>Team is active</AppText>
        <Toggle accessibilityLabel="Team is active" value={active} onValueChange={setActive} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <AppText style={{ flex: 1 }}>Leads with approval permission may approve this team&apos;s tasks</AppText>
        <Toggle accessibilityLabel="Leads may approve tasks" value={leadsApprove} onValueChange={setLeadsApprove} />
      </View>
      <Button label="Save settings" onPress={save} loading={busy} disabled={!changed} />
    </Card>
  );
}

/** Super Admin: one team — settings, leads, members and the faculty coordinator (§10.3). */
export function TeamAdminScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { spacing } = useTheme();
  const team = useTeam(id ?? null);
  const volunteers = useStaffByRole('volunteer');
  const desk = useStaffByRole('desk');
  const leads = useStaffByRole('lead');
  const faculty = useStaffByRole('faculty');
  const audit = useAuditLog('team', id ?? null);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [newCoordinator, setNewCoordinator] = useState<string | null>(null);
  const [addMember, setAddMember] = useState<string | null>(null);
  const [addLead, setAddLead] = useState<string | null>(null);

  const names = useMemo(
    () =>
      new Map(
        [...(volunteers.data ?? []), ...(desk.data ?? []), ...(leads.data ?? []), ...(faculty.data ?? [])].map((s) => [
          s.uid,
          s.displayName,
        ]),
      ),
    [volunteers.data, desk.data, leads.data, faculty.data],
  );

  const membership = async (userId: string, membershipRole: 'member' | 'lead', action: 'add' | 'remove') => {
    if (!id) return;
    if (action === 'remove') {
      const ok = await confirmAction(
        membershipRole === 'lead' ? 'Remove this lead?' : 'Remove this member?',
        `${names.get(userId) ?? 'This person'} leaves the team. Their history is kept; open tasks must be reassigned first.`,
        'Remove',
        true,
      );
      if (!ok) return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await teamsRepository.setMembership({ teamId: id as TeamId, userId, membershipRole, action, reason: null });
      setAddMember(null);
      setAddLead(null);
      setMessage({ tone: 'success', text: action === 'add' ? 'Added to the team.' : 'Removed from the team.' });
    } catch (e) {
      setMessage({ tone: 'danger', text: toUserMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  const reassign = async (reason: string) => {
    if (!id || !newCoordinator) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await tasksRepository.reassignCoordinator({
        scopeType: 'team',
        scopeId: id,
        facultyUserId: newCoordinator,
        reason,
      });
      setMessage({
        tone: 'success',
        text: `Coordinator changed; ${res.tasksMoved} open task(s) moved. The previous assignment is kept in history.`,
      });
      setNewCoordinator(null);
    } catch (e) {
      setMessage({ tone: 'danger', text: toUserMessage(e) });
      setNewCoordinator(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Team" showBack onRefresh={team.refresh}>
      {message ? (
        <Banner
          tone={message.tone}
          title={message.tone === 'success' ? 'Done' : 'Not changed'}
          message={message.text}
        />
      ) : null}
      <ResourceView resource={team} loadingLabel="Loading team…">
        {(t) =>
          !t ? (
            <Banner tone="warning" title="Team not found" />
          ) : (
            <View style={{ gap: spacing.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <AppText variant="title" style={{ flex: 1 }}>
                  {t.name}
                </AppText>
                {t.status === 'inactive' ? <Badge label="INACTIVE" /> : null}
              </View>
              <Settings
                key={`${t.description}-${t.status}-${t.leadsCanApproveTasks}`}
                team={t}
                onSaved={(text) => setMessage({ tone: 'success', text })}
              />

              <SectionHeader title="Faculty coordinator" />
              <AppText>
                {t.facultyCoordinatorIds.length
                  ? t.facultyCoordinatorIds.map((f) => names.get(f) ?? 'Faculty member').join(', ')
                  : 'No coordinator assigned yet.'}
              </AppText>
              <ChipGroup
                options={(faculty.data ?? [])
                  .filter((f) => !t.facultyCoordinatorIds.includes(f.uid))
                  .map((f) => ({ value: f.uid, label: f.displayName }))}
                selected={newCoordinator ? [newCoordinator] : []}
                onToggle={setNewCoordinator}
                accessibilityLabel="New faculty coordinator"
              />
              <AppText variant="caption" tone="muted">
                Choosing someone asks for a reason, ends the current assignment (kept in history) and moves the
                team&apos;s open tasks to them.
              </AppText>

              <SectionHeader title={`Leads (${t.leadUserIds.length})`} />
              {t.leadUserIds.map((uid) => (
                <ListRow
                  key={uid}
                  title={names.get(uid) ?? 'Team lead'}
                  right={
                    <Button
                      label="Remove"
                      variant="ghost"
                      fullWidth={false}
                      disabled={busy}
                      onPress={() => membership(uid, 'lead', 'remove')}
                    />
                  }
                />
              ))}
              <ChipGroup
                options={(leads.data ?? [])
                  .filter((l) => !t.leadUserIds.includes(l.uid))
                  .map((l) => ({ value: l.uid, label: l.displayName }))}
                selected={addLead ? [addLead] : []}
                onToggle={(u) => setAddLead(addLead === u ? null : u)}
                accessibilityLabel="Add a lead"
              />
              {addLead ? (
                <Button label="Add as lead" loading={busy} onPress={() => membership(addLead, 'lead', 'add')} />
              ) : null}

              <SectionHeader title={`Members (${t.memberUserIds.length})`} />
              {t.memberUserIds.length === 0 ? <AppText tone="muted">No members yet.</AppText> : null}
              {t.memberUserIds.map((uid) => (
                <ListRow
                  key={uid}
                  title={names.get(uid) ?? 'Team member'}
                  right={
                    <Button
                      label="Remove"
                      variant="ghost"
                      fullWidth={false}
                      disabled={busy}
                      onPress={() => membership(uid, 'member', 'remove')}
                    />
                  }
                />
              ))}
              <ChipGroup
                options={[...(volunteers.data ?? []), ...(desk.data ?? [])]
                  .filter((v) => !t.memberUserIds.includes(v.uid))
                  .map((v) => ({ value: v.uid, label: v.displayName }))}
                selected={addMember ? [addMember] : []}
                onToggle={(u) => setAddMember(addMember === u ? null : u)}
                accessibilityLabel="Add a member"
              />
              {addMember ? (
                <Button label="Add as member" loading={busy} onPress={() => membership(addMember, 'member', 'add')} />
              ) : null}
            </View>
          )
        }
      </ResourceView>
      <ReasonDialog
        visible={newCoordinator !== null}
        title={`Make ${newCoordinator ? (names.get(newCoordinator) ?? 'this person') : ''} the coordinator?`}
        message="The current coordinator's assignment ends and is kept in history."
        confirmLabel="Reassign"
        busy={busy}
        onCancel={() => setNewCoordinator(null)}
        onConfirm={reassign}
      />
      <SectionHeader title="History" />
      <ResourceView resource={audit} isEmpty={(l) => l.length === 0} empty={{ title: 'No recorded changes' }}>
        {(rows) =>
          rows.map((a) => (
            <AppText key={a.id} variant="caption">
              {a.at ? formatDateTime(a.at) : '—'} · {a.action}
              {a.details.reason ? ` — ${String(a.details.reason)}` : ''}
            </AppText>
          ))
        }
      </ResourceView>
    </Screen>
  );
}
