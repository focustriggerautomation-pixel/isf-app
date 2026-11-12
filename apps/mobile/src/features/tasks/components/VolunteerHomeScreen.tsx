import { Ionicons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { TASK_STATUS_LABELS, TEAMS, availableTaskActions, type AnyTaskAction, type TaskStatus } from '@isf/shared';
import { PendingSyncBanner, SheetCard, SheetSection } from '@/components/home';
import { RoleHome } from '@/components/sky';
import { AppText, Button, ResourceView, notify } from '@/components/ui';
import { PressableScale } from '@/components/ui/motion';
import { OnHeroProvider } from '@/components/ui/onHero';
import { NotificationBell } from '@/features/announcements';
import { useSession } from '@/features/auth';
import { useMyShifts } from '@/features/shifts/hooks/useShifts';
import { toUserMessage } from '@/lib/errors';
import { formatDate, formatTime, useNow } from '@/lib/time';
import { RoleGuide } from '@/navigation/roleGuides';
import { ROLE_GROUP } from '@/navigation/roles';
import { istDateKey } from '@isf/shared';
import { SKY, useTheme } from '@/theme';
import { useTaskAction, useTasks } from '../hooks/useTasks';
import { isOverdue, type TaskModel } from '../models';

type Filter = 'active' | 'review' | 'done';
const ACTIVE: readonly TaskStatus[] = ['draft', 'assigned', 'accepted', 'in_progress', 'blocked'];
const matches = (t: TaskModel, f: Filter) =>
  f === 'active'
    ? ACTIVE.includes(t.status)
    : f === 'review'
      ? t.status === 'submitted'
      : t.status === 'completed' || t.status === 'cancelled';
const RANK: Record<TaskStatus, number> = {
  in_progress: 0,
  blocked: 1,
  accepted: 2,
  assigned: 3,
  draft: 4,
  submitted: 5,
  completed: 6,
  cancelled: 7,
};
/** The task being worked on right now, if any. */
const WORKING: readonly TaskStatus[] = ['in_progress', 'blocked', 'accepted'];

/** Step-forward actions run from home; the ones that need words (submit, blocker) open the task. */
const DIRECT: readonly AnyTaskAction[] = ['acknowledge', 'start', 'unblock', 'complete'];
const FORWARD: readonly AnyTaskAction[] = ['acknowledge', 'start', 'unblock', 'submit', 'complete'];
const LABEL: Partial<Record<AnyTaskAction, string>> = {
  acknowledge: 'Acknowledge',
  start: 'Start task',
  unblock: 'Resume',
  submit: 'Submit for review',
  complete: 'Mark complete',
  block: 'Report blocker',
};

const TALLY: { value: Filter; label: string; color: string }[] = [
  { value: 'active', label: 'To do', color: SKY.ember },
  { value: 'review', label: 'In review', color: SKY.turmeric },
  { value: 'done', label: 'Done', color: '#1F6B52' },
];

/** One woven block per task, three wefts deep (canvas tally); at most eight shown per column. */
function TallyBlocks({ n, color }: { n: number; color: string }) {
  const shown = Math.min(n, 8);
  if (!shown) return <View style={{ height: 11 }} />;
  const d = Array.from({ length: shown }, (_, i) =>
    [0, 1, 2].map((y) => `M${i * 12 + (y % 2)} ${y * 4}h9v3h-9Z`).join(''),
  ).join('');
  return (
    <View aria-hidden>
      <Svg width={shown * 12} height={11}>
        <Path d={d} fill={color} />
      </Svg>
    </View>
  );
}

function dueLine(t: TaskModel, now: number): string | null {
  if (!t.dueAt) return null;
  const due = Date.parse(t.dueAt);
  const time = formatTime(t.dueAt);
  if (isOverdue(t, now)) return `Overdue since ${time}`;
  const minutes = Math.round((due - now) / 60_000);
  if (istDateKey(due) !== istDateKey(now)) return `Due ${formatDate(t.dueAt)}, ${time}`;
  return minutes < 120 ? `Due ${time}, in ${minutes} min.` : `Due ${time}.`;
}

/**
 * Volunteer home (canvas "Home: volunteer (My tasks)"): the shift in the sky, a woven tally of the
 * work, the task in hand as a forest card with its one step forward, then what is next.
 */
export function VolunteerHomeScreen() {
  const session = useSession();
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const tasks = useTasks({ kind: 'mine' });
  const shifts = useMyShifts();
  const runAction = useTaskAction();
  const now = useNow();
  const [filter, setFilter] = useState<Filter>('active');
  const [busy, setBusy] = useState<string | null>(null);
  const group = ROLE_GROUP[session.role];
  const actor = { uid: session.uid, role: session.role, caps: session.caps, scope: session.scope };
  const open = (t: TaskModel) => router.push(`/${group}/task/${t.id}` as Href);

  const all = useMemo(() => tasks.data ?? [], [tasks.data]);
  const counts = useMemo(
    () =>
      Object.fromEntries(TALLY.map((c) => [c.value, all.filter((t) => matches(t, c.value)).length])) as Record<
        Filter,
        number
      >,
    [all],
  );
  const list = useMemo(
    () =>
      all
        .filter((t) => matches(t, filter))
        .sort(
          (a, b) =>
            RANK[a.status] - RANK[b.status] ||
            Number(isOverdue(b)) - Number(isOverdue(a)) ||
            (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9'),
        ),
    [all, filter],
  );
  const current = filter === 'active' ? (list.find((t) => WORKING.includes(t.status)) ?? null) : null;
  const rest = current ? list.filter((t) => t.id !== current.id) : list;

  const shiftToday = (shifts.data ?? [])
    .filter((s) => s.status === 'scheduled' && istDateKey(Date.parse(s.startAt)) === istDateKey(now))
    .find((s) => Date.parse(s.endAt) > now);
  const teams = session.scope.memberTeamIds.map((id) => TEAMS.find((t) => t.id === id)?.name ?? id);
  const eyebrow = shiftToday
    ? `Shift today ${formatTime(shiftToday.startAt)} to ${formatTime(shiftToday.endAt)}${shiftToday.locationText ? ` · ${shiftToday.locationText}` : ''}`
    : teams.length
      ? `Volunteer · ${teams.join(', ')}`
      : 'Volunteer';

  const act = async (t: TaskModel, action: AnyTaskAction) => {
    if (!DIRECT.includes(action)) return open(t);
    setBusy(t.id);
    try {
      const r = await runAction(t, action);
      if (r.status === 'queued') notify('Saved on this phone', 'It will sync when you are back online.');
    } catch (error) {
      notify('Could not update the task', toUserMessage(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <RoleHome
      variant="compact"
      seed="volunteer-home"
      eyebrow={eyebrow}
      title="My tasks"
      subtitle="What your team needs from you"
      headerRight={<NotificationBell />}
      onRefresh={tasks.refresh}
      testID="task-list"
    >
      <RoleGuide role="volunteer" />
      <PendingSyncBanner />
      <SheetCard style={{ flexDirection: 'row', paddingVertical: 14 }}>
        {TALLY.map((c) => {
          const on = filter === c.value;
          return (
            <PressableScale
              key={c.value}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${c.label}, ${counts[c.value]}`}
              onPress={() => setFilter(c.value)}
              style={{ flex: 1, gap: 8, minHeight: 48 }}
            >
              <TallyBlocks n={counts[c.value]} color={c.color} />
              <AppText variant="caption" style={{ color: on ? colors.text : colors.textMuted }}>
                {c.label}{' '}
                <AppText variant="label" style={{ fontSize: 13, color: colors.text }}>
                  {counts[c.value]}
                </AppText>
              </AppText>
              {on ? <View style={{ height: 2, width: 22, borderRadius: 1, backgroundColor: colors.ember }} /> : null}
            </PressableScale>
          );
        })}
      </SheetCard>
      <ResourceView resource={tasks} loadingLabel="Loading tasks…">
        {() => (
          <>
            {current ? (
              <CurrentTaskCard
                task={current}
                actions={availableTaskActions(current, actor)}
                busy={busy === current.id}
                now={now}
                onAction={(a) => act(current, a)}
                onOpen={() => open(current)}
              />
            ) : null}
            <SheetSection
              title={filter === 'active' ? (current ? 'Next' : 'To do') : filter === 'review' ? 'In review' : 'Done'}
            >
              {rest.length === 0 ? (
                <AppText tone="muted" style={{ paddingVertical: spacing.md }}>
                  {filter === 'active' ? 'Nothing else waiting. Your team will assign more here.' : 'Nothing here yet.'}
                </AppText>
              ) : (
                rest.map((t, i) => (
                  <NextRow
                    key={t.id}
                    task={t}
                    now={now}
                    last={i === rest.length - 1}
                    quick={
                      i === 0
                        ? availableTaskActions(t, actor).find((a) => a === 'start' || a === 'acknowledge')
                        : undefined
                    }
                    busy={busy === t.id}
                    onQuick={(a) => act(t, a)}
                    onOpen={() => open(t)}
                  />
                ))
              )}
            </SheetSection>
          </>
        )}
      </ResourceView>
    </RoleHome>
  );
}

function CurrentTaskCard({
  task,
  actions,
  busy,
  now,
  onAction,
  onOpen,
}: {
  task: TaskModel;
  actions: readonly AnyTaskAction[];
  busy: boolean;
  now: number;
  onAction: (a: AnyTaskAction) => void;
  onOpen: () => void;
}) {
  const { colors, radii, spacing } = useTheme();
  const forward = FORWARD.find((a) => actions.includes(a));
  const blocker = actions.includes('block');
  const urgent = task.priority === 'high' || task.priority === 'urgent';
  const due = dueLine(task, now);
  return (
    <OnHeroProvider value>
      <View style={{ backgroundColor: colors.hero, borderRadius: radii.lg, padding: spacing.lg, gap: spacing.sm }}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`Open ${task.title}`}
          onPress={onOpen}
          style={{ gap: spacing.sm }}
        >
          <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
            <View
              style={{
                height: 24,
                paddingHorizontal: 10,
                borderRadius: 12,
                backgroundColor: task.status === 'blocked' ? '#ff9c8f' : SKY.ember,
                justifyContent: 'center',
              }}
            >
              <AppText variant="badge" style={{ color: SKY.forest, fontFamily: 'Inter_700Bold' }}>
                {TASK_STATUS_LABELS[task.status]}
              </AppText>
            </View>
            {urgent ? (
              <View
                style={{
                  height: 24,
                  paddingHorizontal: 10,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: 'rgba(214, 178, 94, 0.6)',
                  justifyContent: 'center',
                }}
              >
                <AppText variant="badge" style={{ color: SKY.turmeric }}>
                  {task.priority === 'urgent' ? 'Urgent' : 'High priority'}
                </AppText>
              </View>
            ) : null}
          </View>
          <AppText variant="person" style={{ color: SKY.ivory, fontSize: 20, lineHeight: 26 }}>
            {task.title}
          </AppText>
          {task.locationText ? (
            <AppText variant="caption" style={{ color: SKY.lichen }}>
              {task.locationText}
            </AppText>
          ) : null}
          {due ? (
            <AppText variant="caption" style={{ color: isOverdue(task, now) ? '#ff9c8f' : SKY.lichen }}>
              {due}
            </AppText>
          ) : null}
          {task.status === 'blocked' && task.blockedReason ? (
            <AppText variant="caption" style={{ color: SKY.lichen }}>
              Blocked: {task.blockedReason}
            </AppText>
          ) : null}
        </PressableScale>
        {forward || blocker ? (
          <View style={{ flexDirection: 'row', gap: 10, marginTop: spacing.xs }}>
            {forward ? (
              <Button
                variant="open"
                label={LABEL[forward] ?? forward}
                loading={busy}
                onPress={() => onAction(forward)}
                style={{ flex: 1, paddingHorizontal: spacing.sm }}
              />
            ) : null}
            {blocker ? (
              <Button
                variant="secondary"
                label="Report blocker"
                onPress={() => onAction('block')}
                style={{ flex: forward ? 0.8 : 1, paddingHorizontal: spacing.sm }}
              />
            ) : null}
          </View>
        ) : null}
      </View>
    </OnHeroProvider>
  );
}

function NextRow({
  task,
  now,
  last,
  quick,
  busy,
  onQuick,
  onOpen,
}: {
  task: TaskModel;
  now: number;
  last: boolean;
  quick?: AnyTaskAction;
  busy: boolean;
  onQuick: (a: AnyTaskAction) => void;
  onOpen: () => void;
}) {
  const { colors, spacing } = useTheme();
  const overdue = isOverdue(task, now);
  const due = task.dueAt ? `Due ${formatTime(task.dueAt)}` : null;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        paddingVertical: spacing.md,
        borderBottomWidth: last ? 0 : 1,
        borderColor: colors.border,
      }}
    >
      <PressableScale
        accessibilityRole="button"
        onPress={onOpen}
        style={{ flex: 1, gap: 2, minHeight: 44, justifyContent: 'center' }}
      >
        <AppText variant="label" numberOfLines={2}>
          {task.title}
        </AppText>
        <AppText
          variant="caption"
          style={{
            color: overdue ? colors.swatches.terracotta.ink : colors.textMuted,
            fontFamily: overdue ? 'Inter_600SemiBold' : undefined,
          }}
        >
          {overdue ? `Overdue${due ? ` · ${due}` : ''}` : `${TASK_STATUS_LABELS[task.status]}.${due ? ` ${due}` : ''}`}
        </AppText>
      </PressableScale>
      {quick ? (
        <Button
          variant="open"
          label={LABEL[quick] ?? quick}
          fullWidth={false}
          loading={busy}
          onPress={() => onQuick(quick)}
          style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: 999 }}
        />
      ) : (
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} importantForAccessibility="no" />
      )}
    </View>
  );
}
