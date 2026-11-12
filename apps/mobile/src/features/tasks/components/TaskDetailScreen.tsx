import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import {
  availableTaskActions,
  canManageTeamTasks,
  isSuperAdmin,
  taskActionRequiresReason,
  TASK_STATUS_LABELS,
  TEAMS,
  type AnyTaskAction,
  type TaskStatus,
} from '@isf/shared';
import {
  AppText,
  Badge,
  Banner,
  Button,
  Card,
  KeyValue,
  ReasonDialog,
  ResourceView,
  Screen,
  SectionHeader,
  StepTracker,
  TaskStatusBadge,
  TextField,
  notify,
} from '@/components/ui';
import { useSession } from '@/features/auth';
import { toUserMessage } from '@/lib/errors';
import { useWriteQueue } from '@/lib/offline';
import { formatDateTime } from '@/lib/time';
import { ROLE_GROUP } from '@/navigation/roles';
import { useTheme } from '@/theme';
import { useAddTaskNote, useTask, useTaskAction, useTaskHistory } from '../hooks/useTasks';
import { isOverdue } from '../models';
import { tasksRepository } from '../repository';

const ACTION_LABEL: Record<AnyTaskAction, string> = {
  publish: 'Publish to assignees',
  acknowledge: 'Acknowledge',
  start: 'Start task',
  block: 'Report blocker',
  unblock: 'Resume (unblock)',
  submit: 'Submit for review',
  complete: 'Mark complete',
  approve: 'Approve',
  request_changes: 'Request changes',
  cancel: 'Cancel task',
};

/** The one thing to do next, in plain words, keyed by the first available action. */
const NEXT_STEP: [AnyTaskAction, string][] = [
  ['publish', 'This task is a draft. Publish it to send it to the volunteers.'],
  ['acknowledge', 'Confirm that you have read this task.'],
  ['start', 'Tap Start task when you begin working on it.'],
  ['unblock', 'When the problem is solved, resume the task.'],
  ['submit', 'When you have finished, submit it for review.'],
  ['complete', 'When you have finished, mark it complete.'],
  ['approve', 'Check the work, then approve it or request changes.'],
];

/** Main actions first, then the others; warnings (blocker, cancel) last. */
const PRIMARY: readonly AnyTaskAction[] = [
  'publish',
  'acknowledge',
  'start',
  'unblock',
  'submit',
  'complete',
  'approve',
];
const WARNING: readonly AnyTaskAction[] = ['block', 'cancel'];
/** Rarely needed, so folded under "More options" instead of shown as buttons. */
const TUCKED: readonly AnyTaskAction[] = ['cancel'];
const variantOf = (a: AnyTaskAction) =>
  PRIMARY.includes(a) ? 'primary' : WARNING.includes(a) ? 'danger' : 'secondary';
const RANK = { primary: 0, secondary: 1, danger: 2 } as const;

function progress(status: TaskStatus, requiresReview: boolean) {
  const steps = requiresReview ? ['To do', 'Working on it', 'In review', 'Done'] : ['To do', 'Working on it', 'Done'];
  const current: Partial<Record<TaskStatus, number>> = {
    assigned: 0,
    accepted: 0,
    in_progress: 1,
    blocked: 1,
    submitted: 2,
    completed: steps.length,
  };
  return { steps, current: current[status] };
}

/** Task detail with the actions the shared state machine allows this user (§9.3). */
export function TaskDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useSession();
  const router = useRouter();
  const { spacing } = useTheme();
  const task = useTask(id ?? null);
  const history = useTaskHistory(id ?? null);
  const runAction = useTaskAction();
  const addNote = useAddTaskNote();
  const { items } = useWriteQueue();
  const [pending, setPending] = useState<AnyTaskAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [evidence, setEvidence] = useState<string[]>([]);
  const [moreOpen, setMoreOpen] = useState(false);
  const [message, setMessage] = useState<{
    tone: 'success' | 'warning' | 'danger';
    title: string;
    text?: string;
  } | null>(null);
  const actor = { uid: session.uid, role: session.role, caps: session.caps, scope: session.scope };
  const group = ROLE_GROUP[session.role];

  const run = async (action: AnyTaskAction, comment?: string) => {
    const t = task.data;
    if (!t) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await runAction(t, action, comment, action === 'submit' ? evidence : undefined);
      setPending(null);
      setMessage(
        res.status === 'queued'
          ? {
              tone: 'warning',
              title: 'Saved — waiting to sync',
              text: 'You are offline. This is not done until it syncs.',
            }
          : { tone: 'success', title: `${ACTION_LABEL[action]} — done` },
      );
      if (action === 'submit') setEvidence([]);
    } catch (e) {
      setMessage({ tone: 'danger', title: 'Could not update the task', text: toUserMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  const attachPhoto = async () => {
    const t = task.data;
    if (!t) return;
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 });
    const asset = picked.assets?.[0];
    if (picked.canceled || !asset) return;
    try {
      setBusy(true);
      const path = await tasksRepository.uploadEvidence(t.id, session.uid, asset.uri);
      setEvidence((e) => [...e, path]);
    } catch (e) {
      notify('Upload failed', toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Task" showBack onRefresh={task.refresh}>
      <ResourceView resource={task} loadingLabel="Loading task…">
        {(t) => {
          if (!t)
            return (
              <Banner tone="warning" title="Task not found" message="It may have been reassigned to someone else." />
            );
          const actions = [...availableTaskActions(t, actor)].sort((a, b) => RANK[variantOf(a)] - RANK[variantOf(b)]);
          const shown = actions.filter((a) => !TUCKED.includes(a));
          const tucked = actions.filter((a) => TUCKED.includes(a));
          const next = NEXT_STEP.find(([a]) => actions.includes(a))?.[1];
          const track = progress(t.status, t.requiresReview);
          const queued = items.filter((i) => (i.payload as { taskId?: string }).taskId === t.id);
          const manager = isSuperAdmin(actor) || canManageTeamTasks(actor, t.teamId);
          const canEdit = manager && t.status !== 'completed' && t.status !== 'cancelled';
          return (
            <View style={{ gap: spacing.md }}>
              <Card>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                  <TaskStatusBadge status={t.status} />
                  <Badge
                    label={t.priority.toUpperCase()}
                    tone={t.priority === 'urgent' || t.priority === 'high' ? 'danger' : 'neutral'}
                  />
                  {isOverdue(t) ? <Badge label="OVERDUE" tone="danger" /> : null}
                </View>
                <AppText variant="title">{t.title}</AppText>
                {track.current !== undefined ? (
                  <View style={{ marginVertical: spacing.sm }}>
                    <StepTracker steps={track.steps} current={track.current} />
                  </View>
                ) : null}
                {t.description ? <AppText>{t.description}</AppText> : null}
                <KeyValue label="Team" value={TEAMS.find((x) => x.id === t.teamId)?.name ?? t.teamId} />
                {t.locationText ? <KeyValue label="Where" value={t.locationText} /> : null}
                {t.startAt ? <KeyValue label="Starts" value={formatDateTime(t.startAt)} /> : null}
                {t.dueAt ? <KeyValue label="Due" value={formatDateTime(t.dueAt)} /> : null}
                <KeyValue label="Coordinator" value={t.responsibleFacultyName ?? 'Not assigned'} />
                <KeyValue label="Review" value={t.requiresReview ? 'Faculty review required' : 'No review needed'} />
                {t.blockedReason ? <Banner tone="danger" title="Blocked" message={t.blockedReason} /> : null}
                {t.submissionNote ? <Banner tone="info" title="Submitted" message={t.submissionNote} /> : null}
                {t.reviewNote ? <Banner tone="warning" title="Reviewer note" message={t.reviewNote} /> : null}
              </Card>
              {queued.length ? (
                <Banner
                  tone="warning"
                  title={`${queued.length} change(s) waiting to sync`}
                  message="Shown as pending until the server confirms."
                />
              ) : null}
              {message ? <Banner tone={message.tone} title={message.title} message={message.text} /> : null}
              {next ? (
                <View style={{ gap: spacing.xxs }} accessible>
                  <AppText variant="eyebrow" tone="accent">
                    Next step
                  </AppText>
                  <AppText variant="bodyStrong">{next}</AppText>
                </View>
              ) : null}
              {actions.includes('submit') ? (
                <Card>
                  <AppText variant="label">Evidence (optional)</AppText>
                  <AppText variant="caption" tone="muted">
                    {evidence.length
                      ? `${evidence.length} photo(s) attached`
                      : 'Attach photos before submitting (needs a connection).'}
                  </AppText>
                  <Button
                    label="Attach photo"
                    variant="secondary"
                    icon="image-outline"
                    onPress={attachPhoto}
                    loading={busy}
                  />
                </Card>
              ) : null}
              {shown.map((a) => (
                <Button
                  key={a}
                  label={ACTION_LABEL[a]}
                  variant={variantOf(a)}
                  onPress={() => (taskActionRequiresReason(a) ? setPending(a) : void run(a))}
                  loading={busy && pending === null}
                  testID={`task-action-${a}`}
                />
              ))}
              {canEdit || tucked.length ? (
                <Button
                  label={moreOpen ? 'Fewer options' : 'More options'}
                  variant="ghost"
                  icon={moreOpen ? 'chevron-up' : 'ellipsis-horizontal'}
                  onPress={() => setMoreOpen((o) => !o)}
                  testID="task-more-options"
                />
              ) : null}
              {moreOpen && canEdit ? (
                <Button
                  label="Edit task / assignees"
                  variant="secondary"
                  icon="create-outline"
                  onPress={() => router.push(`/${group}/task-form?id=${t.id}` as Href)}
                />
              ) : null}
              {moreOpen
                ? tucked.map((a) => (
                    <Button
                      key={a}
                      label={ACTION_LABEL[a]}
                      variant={variantOf(a)}
                      onPress={() => (taskActionRequiresReason(a) ? setPending(a) : void run(a))}
                      loading={busy && pending === null}
                      testID={`task-action-${a}`}
                    />
                  ))
                : null}
              <ReasonDialog
                visible={pending !== null}
                title={pending ? ACTION_LABEL[pending] : ''}
                message={
                  pending === 'submit'
                    ? 'Describe what was done.'
                    : pending === 'block'
                      ? 'What is blocking you? Your coordinator is notified.'
                      : undefined
                }
                confirmLabel={pending ? ACTION_LABEL[pending] : 'Confirm'}
                destructive={pending === 'cancel'}
                busy={busy}
                onCancel={() => setPending(null)}
                onConfirm={(reason) => pending && run(pending, reason)}
              />
              <SectionHeader title="Progress notes" />
              <TextField label="Add a note" value={note} onChangeText={setNote} multiline />
              {/* The button appears once there is something to save. */}
              {note.trim() ? (
                <Button
                  label="Add note"
                  variant="secondary"
                  onPress={async () => {
                    try {
                      const res = await addNote(t, note.trim());
                      setNote('');
                      setMessage(
                        res.status === 'queued'
                          ? { tone: 'warning', title: 'Note saved — waiting to sync' }
                          : { tone: 'success', title: 'Note added' },
                      );
                    } catch (e) {
                      setMessage({ tone: 'danger', title: 'Could not add note', text: toUserMessage(e) });
                    }
                  }}
                />
              ) : null}
            </View>
          );
        }}
      </ResourceView>
      <SectionHeader title="History" />
      <ResourceView resource={history} isEmpty={(h) => h.length === 0} empty={{ title: 'No history yet' }}>
        {(rows) =>
          rows.map((h) => (
            <AppText key={h.id} variant="caption">
              {h.at ? formatDateTime(h.at) : '—'} · {h.action.replace('_', ' ')}
              {h.newStatus && h.previousStatus !== h.newStatus ? ` → ${TASK_STATUS_LABELS[h.newStatus]}` : ''} (
              {h.actorRole}){h.comment ? ` — ${h.comment}` : ''}
            </AppText>
          ))
        }
      </ResourceView>
    </Screen>
  );
}
