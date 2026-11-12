import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { isSuperAdmin, TASK_PRIORITIES, TEAMS, type TaskPriority } from '@isf/shared';
import { AppText, Banner, Button, ChipGroup, LoadingState, Screen, TextField, Toggle } from '@/components/ui';
import { useSession } from '@/features/auth';
import { useStaffByRole, useTeamMembers } from '@/features/teams';
import { toUserMessage } from '@/lib/errors';
import { newOperationId } from '@/lib/ids';
import { parseIstInput, toIstInput } from '@/lib/time';
import { useTheme } from '@/theme';
import { useTask } from '../hooks/useTasks';
import type { TaskModel } from '../models';
import { tasksRepository } from '../repository';

/** Create or edit a task (Super Admin, or a lead for their team) — §10.4. */
export function TaskFormScreen() {
  const { id, teamId } = useLocalSearchParams<{ id?: string; teamId?: string }>();
  const existing = useTask(id ?? null);
  if (id && existing.data === undefined) return <LoadingState />;
  return <TaskForm key={id ?? 'new'} existing={existing.data ?? null} defaultTeam={teamId ?? null} />;
}

function TaskForm({ existing, defaultTeam }: { existing: TaskModel | null; defaultTeam: string | null }) {
  const session = useSession();
  const router = useRouter();
  const { spacing } = useTheme();
  const admin = isSuperAdmin(session);
  const teamChoices = admin ? TEAMS.map((t) => t.id) : session.scope.leadTeamIds;
  const [picked, setTeamId] = useState<string | null>(existing?.teamId ?? defaultTeam ?? null);
  const teamId = picked ?? teamChoices[0] ?? 'management';
  const [title, setTitle] = useState(existing?.title ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [location, setLocation] = useState(existing?.locationText ?? '');
  const [priority, setPriority] = useState<TaskPriority>(existing?.priority ?? 'medium');
  const [start, setStart] = useState(existing?.startAt ? toIstInput(existing.startAt) : '');
  const [due, setDue] = useState(existing?.dueAt ? toIstInput(existing.dueAt) : '');
  const [requiresReview, setRequiresReview] = useState(existing?.requiresReview ?? true);
  const [requiresAck, setRequiresAck] = useState(existing?.requiresAcknowledgement ?? false);
  const [assignees, setAssignees] = useState<string[]>(existing?.assigneeIds ?? []);
  const [facultyId, setFacultyId] = useState<string | null>(existing?.responsibleFacultyId ?? null);
  const [publish, setPublish] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [operationId] = useState(newOperationId);
  const members = useTeamMembers(teamId);
  const faculty = useStaffByRole('faculty');

  const save = async () => {
    const e: Record<string, string> = {};
    if (title.trim().length < 3) e.title = 'Give the task a short title';
    const startIso = start.trim() ? parseIstInput(start) : null;
    const dueIso = due.trim() ? parseIstInput(due) : null;
    if (start.trim() && !startIso) e.start = 'Use YYYY-MM-DD HH:MM (IST)';
    if (due.trim() && !dueIso) e.due = 'Use YYYY-MM-DD HH:MM (IST)';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      if (existing) {
        await tasksRepository.update({
          taskId: existing.id,
          expectedVersion: existing.version,
          fields: {
            title: title.trim(),
            description: description.trim(),
            locationText: location.trim() || null,
            priority,
            startAt: startIso,
            dueAt: dueIso,
            requiresReview,
            requiresAcknowledgement: requiresAck,
          },
        });
        if (assignees.join() !== existing.assigneeIds.join()) {
          await tasksRepository.assign({ taskId: existing.id, volunteerUserIds: assignees });
        }
        if (admin && facultyId && facultyId !== existing.responsibleFacultyId) {
          await tasksRepository.reassignCoordinator({
            scopeType: 'task',
            scopeId: existing.id,
            facultyUserId: facultyId,
            reason: 'Changed in task editor',
          });
        }
      } else {
        await tasksRepository.create({
          operationId,
          teamId: teamId as (typeof TEAMS)[number]['id'],
          title: title.trim(),
          description: description.trim(),
          locationText: location.trim() || null,
          priority,
          startAt: startIso,
          dueAt: dueIso,
          requiresReview,
          requiresAcknowledgement: requiresAck,
          responsibleFacultyId: facultyId,
          assigneeIds: assignees,
          publish,
        });
      }
      router.back();
    } catch (err) {
      setErrors({ _form: toUserMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title={existing ? 'Edit task' : 'New task'} showBack>
      {errors._form ? <Banner tone="danger" title="Could not save" message={errors._form} /> : null}
      {!existing ? (
        <>
          <AppText variant="label">Team</AppText>
          <ChipGroup
            options={teamChoices.map((t) => ({ value: t, label: TEAMS.find((x) => x.id === t)?.name ?? t }))}
            selected={[teamId]}
            onToggle={(t) => {
              setTeamId(t);
              setAssignees([]);
            }}
            accessibilityLabel="Team"
          />
        </>
      ) : null}
      <TextField label="Title" value={title} onChangeText={setTitle} error={errors.title} required />
      <TextField label="Instructions" value={description} onChangeText={setDescription} multiline />
      <TextField label="Location" value={location} onChangeText={setLocation} placeholder="e.g. Main gate" />
      <AppText variant="label">Priority</AppText>
      <ChipGroup
        options={TASK_PRIORITIES.map((p) => ({ value: p, label: p[0]!.toUpperCase() + p.slice(1) }))}
        selected={[priority]}
        onToggle={setPriority}
        accessibilityLabel="Priority"
      />
      <TextField
        label="Start (IST)"
        value={start}
        onChangeText={setStart}
        placeholder="2026-12-18 08:00"
        error={errors.start}
      />
      <TextField
        label="Due (IST)"
        value={due}
        onChangeText={setDue}
        placeholder="2026-12-18 10:00"
        error={errors.due}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <AppText style={{ flex: 1 }}>Faculty review before completion</AppText>
        <Toggle
          accessibilityLabel="Faculty review before completion"
          value={requiresReview}
          onValueChange={setRequiresReview}
        />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <AppText style={{ flex: 1 }}>Volunteer must acknowledge first</AppText>
        <Toggle
          accessibilityLabel="Volunteer must acknowledge first"
          value={requiresAck}
          onValueChange={setRequiresAck}
        />
      </View>
      <AppText variant="label">Assign volunteers</AppText>
      {members.data && members.data.length === 0 ? <AppText tone="muted">This team has no members yet.</AppText> : null}
      <ChipGroup
        options={(members.data ?? []).map((m) => ({ value: m.uid, label: m.displayName }))}
        selected={assignees}
        onToggle={(uid) => setAssignees((a) => (a.includes(uid) ? a.filter((x) => x !== uid) : [...a, uid]))}
        accessibilityLabel="Assignees"
      />
      {admin || !existing ? (
        <>
          <AppText variant="label">Responsible faculty coordinator</AppText>
          <AppText variant="caption" tone="muted">
            Leave empty to use the team&apos;s coordinator.
          </AppText>
          <ChipGroup
            options={(faculty.data ?? []).map((f) => ({ value: f.uid, label: f.displayName }))}
            selected={facultyId ? [facultyId] : []}
            onToggle={(uid) => setFacultyId(facultyId === uid ? null : uid)}
            accessibilityLabel="Faculty coordinator"
          />
        </>
      ) : null}
      {!existing ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <AppText style={{ flex: 1 }}>Publish now (otherwise saved as draft)</AppText>
          <Toggle accessibilityLabel="Publish now" value={publish} onValueChange={setPublish} />
        </View>
      ) : null}
      <Button
        label={existing ? 'Save changes' : publish ? 'Create and publish' : 'Save draft'}
        onPress={save}
        loading={busy}
      />
    </Screen>
  );
}
