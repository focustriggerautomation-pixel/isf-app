import { Ionicons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { TEAMS, UNRESOLVED_ASSISTANCE_STATUSES } from '@isf/shared';
import { Initials, SheetCard } from '@/components/home';
import { AppText, Button, ResourceView, Screen, confirmAction, notify } from '@/components/ui';
import { PressableScale } from '@/components/ui/motion';
import { shortAgo } from '@/features/announcements';
import { useAssistanceRequests } from '@/features/assistance/hooks/useAssistance';
import { toUserMessage } from '@/lib/errors';
import { useTheme } from '@/theme';
import { useTaskAction, useTasks } from '../hooks/useTasks';
import type { TaskModel } from '../models';

const teamName = (id: string) => TEAMS.find((t) => t.id === id)?.name ?? id;

/** The next finished task, large, with the two decisions side by side (canvas "Faculty: reviews"). */
function ReviewCard({ task, onOpen }: { task: TaskModel; onOpen: () => void }) {
  const { colors, radii, spacing } = useTheme();
  const review = useTaskAction();
  const [busy, setBusy] = useState(false);
  const team = teamName(task.teamId);
  const approve = async () => {
    if (!(await confirmAction('Approve this task?', `“${task.title}” will be marked completed.`, 'Approve'))) return;
    setBusy(true);
    try {
      await review(task, 'approve');
    } catch (error) {
      notify('Could not approve', toUserMessage(error));
    } finally {
      setBusy(false);
    }
  };
  const photos = task.evidencePaths.length;
  return (
    <SheetCard style={{ gap: spacing.md, borderRadius: radii.xl - 4, padding: spacing.lg + 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Initials name={team} bg={colors.swatches.gold.tint} fg={colors.swatches.gold.ink} />
        <View style={{ flex: 1 }}>
          <AppText variant="label">{team}</AppText>
          <AppText variant="caption" tone="muted">
            Submitted for review
          </AppText>
        </View>
        {task.updatedAt ? (
          <AppText variant="caption" tone="muted">
            {shortAgo(task.updatedAt)} ago
          </AppText>
        ) : null}
      </View>
      <PressableScale
        accessibilityRole="button"
        accessibilityHint="Opens the task"
        onPress={onOpen}
        style={{ gap: spacing.sm }}
      >
        <AppText variant="heading" style={{ fontSize: 19, lineHeight: 25 }}>
          {task.title}
        </AppText>
        {task.submissionNote ? (
          <View style={{ borderLeftWidth: 2, borderColor: colors.outline, paddingLeft: spacing.md }}>
            <AppText style={{ color: colors.textBody }}>{task.submissionNote}</AppText>
          </View>
        ) : null}
        {photos ? (
          <View
            style={{
              height: 120,
              borderRadius: radii.md,
              backgroundColor: colors.surfaceAlt,
              justifyContent: 'flex-end',
              padding: spacing.sm,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                alignSelf: 'flex-start',
                paddingHorizontal: 10,
                height: 30,
                borderRadius: 15,
                backgroundColor: colors.surface,
              }}
            >
              <Ionicons name="camera-outline" size={15} color={colors.text} />
              <AppText variant="badge">
                {photos === 1 ? 'Photo attached' : `${photos} photos attached`}, tap to open
              </AppText>
            </View>
          </View>
        ) : null}
      </PressableScale>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: spacing.xs }}>
        <Button
          label="Ask for changes"
          variant="secondary"
          onPress={onOpen}
          style={{ flex: 1, paddingHorizontal: spacing.sm, borderRadius: 999 }}
        />
        <Button
          label="Approve"
          icon="checkmark"
          loading={busy}
          onPress={() => void approve()}
          style={{
            flex: 1,
            paddingHorizontal: spacing.sm,
            borderRadius: 999,
            backgroundColor: colors.swatches.forest.solid,
            borderColor: colors.swatches.forest.solid,
          }}
        />
      </View>
    </SheetCard>
  );
}

/** Faculty: tasks submitted for review that they coordinate (§3.3 "approve completion"). */
export function ReviewsScreen() {
  const router = useRouter();
  const { colors, radii, spacing } = useTheme();
  const coordinated = useTasks({ kind: 'coordinated' });
  const escalated = useAssistanceRequests('escalated', '');
  const submitted = useMemo(
    () =>
      (coordinated.data ?? [])
        .filter((t) => t.status === 'submitted')
        .sort((a, b) => (a.updatedAt ?? '').localeCompare(b.updatedAt ?? '')),
    [coordinated.data],
  );
  const waiting = (escalated.data ?? []).filter((r) => UNRESOLVED_ASSISTANCE_STATUSES.includes(r.status)).length;
  const open = (t: TaskModel) => router.push(`/(faculty)/task/${t.id}` as Href);
  const [first, ...rest] = submitted;
  return (
    <Screen
      title="Reviews"
      subtitle={
        coordinated.data === undefined
          ? 'Tasks waiting for your approval'
          : `${submitted.length} finished task${submitted.length === 1 ? ' is' : 's are'} waiting for your decision`
      }
      onRefresh={coordinated.refresh}
    >
      <ResourceView
        resource={{ ...coordinated, data: coordinated.data === undefined ? undefined : submitted }}
        isEmpty={(l) => l.length === 0}
        empty={{
          icon: 'clipboard-outline',
          title: 'Nothing to review',
          message: 'Submitted tasks you coordinate will appear here.',
        }}
      >
        {() => (
          <View style={{ gap: spacing.md }}>
            {first ? <ReviewCard key={first.id} task={first} onOpen={() => open(first)} /> : null}
            {rest.length ? (
              <View>
                <AppText variant="heading" style={{ marginBottom: spacing.xs }}>
                  Also waiting
                </AppText>
                {rest.map((t, i) => (
                  <PressableScale
                    key={t.id}
                    accessibilityRole="button"
                    onPress={() => open(t)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: spacing.md,
                      minHeight: 56,
                      borderBottomWidth: i === rest.length - 1 ? 0 : 1,
                      borderColor: colors.border,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <AppText variant="label">{t.title}</AppText>
                      <AppText variant="caption" tone="muted">
                        {teamName(t.teamId)}
                      </AppText>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                  </PressableScale>
                ))}
              </View>
            ) : null}
          </View>
        )}
      </ResourceView>
      {waiting ? (
        <PressableScale
          accessibilityRole="button"
          onPress={() => router.push('/(faculty)/escalations' as Href)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.md,
            padding: spacing.lg,
            borderRadius: radii.md,
            backgroundColor: colors.dangerBg,
          }}
        >
          <Ionicons name="warning-outline" size={20} color={colors.danger} />
          <View style={{ flex: 1 }}>
            <AppText variant="label" style={{ color: colors.danger }}>
              {waiting} visitor request{waiting === 1 ? '' : 's'} escalated
            </AppText>
            <AppText variant="caption" style={{ color: colors.danger }}>
              Volunteers need a decision from you
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.danger} />
        </PressableScale>
      ) : null}
    </Screen>
  );
}
