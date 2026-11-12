import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import {
  CAPABILITIES,
  CAPABILITY_LABELS,
  CAPABILITY_ROLES,
  isStaff,
  ROLE_LABELS,
  ROLES,
  TEAMS,
  type Capability,
  type Role,
  type TeamId,
} from '@isf/shared';
import {
  AppText,
  Badge,
  Banner,
  Button,
  Card,
  ChipGroup,
  KeyValue,
  ReasonDialog,
  ResourceView,
  Screen,
  SectionHeader,
  confirmAction,
} from '@/components/ui';
import { useSession } from '@/features/auth';
import { teamsRepository } from '@/features/teams';
import { toUserMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/time';
import { useTheme } from '@/theme';
import { useAuditLog, useUser } from '../hooks/useAdmin';
import type { AdminUserModel } from '../models';
import { adminRepository } from '../repository';

const teamName = (id: string) => TEAMS.find((t) => t.id === id)?.name ?? id;

type Pending = { kind: 'role'; role: Role; caps: Capability[] } | { kind: 'status' } | null;

function RoleEditor({
  user,
  onRequest,
}: {
  user: AdminUserModel;
  onRequest: (role: Role, caps: Capability[]) => void;
}) {
  const [role, setRole] = useState<Role>(user.role);
  const [caps, setCaps] = useState<Capability[]>(user.caps);
  const allowedCaps = CAPABILITIES.filter((c) => CAPABILITY_ROLES[c].includes(role));
  const changed = role !== user.role || caps.slice().sort().join() !== user.caps.slice().sort().join();
  return (
    <Card>
      <AppText variant="heading">Role and permissions</AppText>
      <AppText variant="caption" tone="muted">
        Until their app picks up the new role, the server refuses their requests rather than act on the old one. Every
        change is audited.
      </AppText>
      <ChipGroup
        options={ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
        selected={[role]}
        onToggle={(r) => {
          setRole(r);
          setCaps((c) => c.filter((x) => CAPABILITY_ROLES[x].includes(r)));
        }}
        accessibilityLabel="Role"
      />
      {allowedCaps.length ? (
        <ChipGroup
          options={allowedCaps.map((c) => ({ value: c, label: CAPABILITY_LABELS[c] }))}
          selected={caps}
          onToggle={(c) => setCaps((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]))}
          accessibilityLabel="Extra permissions"
        />
      ) : null}
      <Button label="Change role…" disabled={!changed} onPress={() => onRequest(role, caps)} testID="change-role" />
    </Card>
  );
}

function TeamEditor({ user, onError }: { user: AdminUserModel; onError: (message: string | null) => void }) {
  const { spacing } = useTheme();
  const [teamId, setTeamId] = useState<TeamId | null>(null);
  const [busy, setBusy] = useState(false);
  const canLead = user.role === 'lead';

  const change = async (team: string, membershipRole: 'member' | 'lead', action: 'add' | 'remove') => {
    if (action === 'remove') {
      const ok = await confirmAction(
        'Remove from team?',
        `${user.displayName} will no longer be part of ${teamName(team)}. Their history is kept.`,
        'Remove',
        true,
      );
      if (!ok) return;
    }
    setBusy(true);
    onError(null);
    try {
      await teamsRepository.setMembership({
        teamId: team as TeamId,
        userId: user.uid,
        membershipRole,
        action,
        reason: null,
      });
      setTeamId(null);
    } catch (e) {
      onError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const rows = [
    ...user.memberTeamIds.map((t) => ({ team: t, role: 'member' as const })),
    ...user.leadTeamIds.map((t) => ({ team: t, role: 'lead' as const })),
  ];
  return (
    <Card>
      <AppText variant="heading">Teams</AppText>
      {rows.length === 0 ? <AppText tone="muted">Not in any team yet.</AppText> : null}
      {rows.map((r) => (
        <View key={`${r.role}-${r.team}`} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <AppText style={{ flex: 1 }}>
            {teamName(r.team)} {r.role === 'lead' ? '(lead)' : ''}
          </AppText>
          <Button
            label="Remove"
            variant="ghost"
            fullWidth={false}
            onPress={() => change(r.team, r.role, 'remove')}
            disabled={busy}
          />
        </View>
      ))}
      {user.facultyTeamIds.length ? (
        <AppText variant="caption" tone="muted">
          Supervises: {user.facultyTeamIds.map(teamName).join(', ')} (change under More → Teams).
        </AppText>
      ) : null}
      {user.role === 'volunteer' || user.role === 'lead' || user.role === 'desk' ? (
        <>
          <AppText variant="label">Add to team</AppText>
          <ChipGroup
            options={TEAMS.filter((t) => !user.memberTeamIds.includes(t.id) && !user.leadTeamIds.includes(t.id)).map(
              (t) => ({ value: t.id, label: t.name }),
            )}
            selected={teamId ? [teamId] : []}
            onToggle={(t) => setTeamId(teamId === t ? null : t)}
            accessibilityLabel="Team to add"
          />
          {teamId ? (
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Button
                label="Add as member"
                variant="secondary"
                style={{ flex: 1 }}
                loading={busy}
                onPress={() => change(teamId, 'member', 'add')}
              />
              {canLead ? (
                <Button
                  label="Add as lead"
                  style={{ flex: 1 }}
                  loading={busy}
                  onPress={() => change(teamId, 'lead', 'add')}
                />
              ) : null}
            </View>
          ) : null}
        </>
      ) : (
        <AppText variant="caption" tone="muted">
          Only volunteers, desk staff and team leads join teams; faculty supervise teams.
        </AppText>
      )}
    </Card>
  );
}

/** Super Admin: one account — role, capabilities, status and teams, with confirmation and audit (§10.2). */
export function UserDetailScreen() {
  const { uid } = useLocalSearchParams<{ uid: string }>();
  const session = useSession();
  const { spacing } = useTheme();
  const user = useUser(uid ?? null);
  const audit = useAuditLog('user', uid ?? null);
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const self = uid === session.uid;

  const confirm = async (reason: string) => {
    const u = user.data;
    if (!u || !pending) return;
    setBusy(true);
    setError(null);
    try {
      if (pending.kind === 'role') {
        await adminRepository.setRole({ uid: u.uid, role: pending.role, caps: pending.caps, reason });
        setDone(`Role changed to ${ROLE_LABELS[pending.role]}.`);
      } else {
        const status = u.accountStatus === 'active' ? 'suspended' : 'active';
        await adminRepository.setStatus({ uid: u.uid, status, reason });
        setDone(status === 'suspended' ? 'Account suspended.' : 'Account reactivated.');
      }
      setPending(null);
    } catch (e) {
      setError(toUserMessage(e));
      setPending(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Person" showBack onRefresh={user.refresh}>
      {error ? <Banner tone="danger" title="Not changed" message={error} /> : null}
      {done ? <Banner tone="success" title="Saved" message={done} /> : null}
      <ResourceView resource={user} loadingLabel="Loading account…">
        {(u) =>
          !u ? (
            <Banner tone="warning" title="Account not found" />
          ) : (
            <View style={{ gap: spacing.md }}>
              <Card>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                  <Badge label={ROLE_LABELS[u.role].toUpperCase()} tone="info" />
                  {u.accountStatus === 'suspended' ? <Badge label="SUSPENDED" tone="danger" /> : null}
                  {u.caps.map((c) => (
                    <Badge key={c} label={CAPABILITY_LABELS[c]} tone="accent" />
                  ))}
                </View>
                <AppText variant="title">{u.displayName || u.email}</AppText>
                <KeyValue label="E-mail" value={u.email} />
                <KeyValue label="Phone" value={u.phone} />
              </Card>
              {self ? (
                <Banner
                  tone="info"
                  title="This is your account"
                  message="Another Super Admin must change your role or status."
                />
              ) : (
                <>
                  <RoleEditor
                    key={`${u.role}-${u.caps.join()}`}
                    user={u}
                    onRequest={(role, caps) => setPending({ kind: 'role', role, caps })}
                  />
                  {isStaff(u.role) ? <TeamEditor user={u} onError={setError} /> : null}
                  <Button
                    label={u.accountStatus === 'active' ? 'Suspend account…' : 'Reactivate account…'}
                    variant={u.accountStatus === 'active' ? 'danger' : 'secondary'}
                    onPress={() => setPending({ kind: 'status' })}
                    testID="toggle-status"
                  />
                </>
              )}
              <ReasonDialog
                visible={pending !== null}
                title={
                  pending?.kind === 'role'
                    ? `Change role to ${ROLE_LABELS[pending.role]}?`
                    : u.accountStatus === 'active'
                      ? 'Suspend this account?'
                      : 'Reactivate this account?'
                }
                message={
                  pending?.kind === 'status' && u.accountStatus === 'active'
                    ? 'They lose access immediately; their records and history are kept.'
                    : undefined
                }
                confirmLabel={
                  pending?.kind === 'role' ? 'Change role' : u.accountStatus === 'active' ? 'Suspend' : 'Reactivate'
                }
                destructive={pending?.kind === 'status' && u.accountStatus === 'active'}
                busy={busy}
                onCancel={() => setPending(null)}
                onConfirm={confirm}
              />
            </View>
          )
        }
      </ResourceView>
      <SectionHeader title="History" />
      <ResourceView resource={audit} isEmpty={(l) => l.length === 0} empty={{ title: 'No recorded changes' }}>
        {(rows) =>
          rows.map((a) => (
            <AppText key={a.id} variant="caption">
              {a.at ? formatDateTime(a.at) : '—'} · {a.action}
              {a.details.toRole ? ` → ${String(a.details.toRole)}` : ''}
              {a.details.reason ? ` — ${String(a.details.reason)}` : ''}
            </AppText>
          ))
        }
      </ResourceView>
    </Screen>
  );
}
