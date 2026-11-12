import { View } from 'react-native';
import { TEAMS, type TaskStatus } from '@isf/shared';
import { AppText, Badge, Card, TaskStatusBadge } from '@/components/ui';
import { useWriteQueue } from '@/lib/offline';
import { formatDateTime } from '@/lib/time';
import { useTheme, type ColorPalette } from '@/theme';
import { isOverdue, type TaskModel } from '../models';

const teamName = (id: string) => TEAMS.find((t) => t.id === id)?.name ?? id;

/** Edge colour per status, so a list reads at a glance: red needs help, gold waits for review. */
function stripeOf(status: TaskStatus, c: ColorPalette): string {
  switch (status) {
    case 'blocked':
      return c.danger;
    case 'submitted':
      return c.swatches.gold.solid;
    case 'in_progress':
      return c.swatches.terracotta.solid;
    case 'assigned':
    case 'accepted':
      return c.swatches.forest.solid;
    case 'completed':
      return c.success;
    default:
      return c.border;
  }
}

export function TaskCard({
  task,
  onPress,
  showTeam = false,
}: {
  task: TaskModel;
  onPress: () => void;
  showTeam?: boolean;
}) {
  const { colors, spacing } = useTheme();
  const { items } = useWriteQueue();
  const pending = items.some((i) => (i.payload as { taskId?: string }).taskId === task.id);
  const overdue = isOverdue(task);
  return (
    <Card
      onPress={onPress}
      stripe={overdue ? colors.danger : stripeOf(task.status, colors)}
      accessibilityLabel={`${task.title}, ${task.status.replace('_', ' ')}`}
      testID={`task-${task.id}`}
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        <TaskStatusBadge status={task.status} />
        {task.priority === 'urgent' || task.priority === 'high' ? (
          <Badge label={task.priority.toUpperCase()} tone="danger" />
        ) : null}
        {overdue ? <Badge label="OVERDUE" tone="danger" /> : null}
        {pending ? <Badge label="PENDING SYNC" tone="warning" /> : null}
      </View>
      <AppText variant="bodyStrong">{task.title}</AppText>
      <AppText variant="caption" tone="muted">
        {[
          showTeam ? teamName(task.teamId) : null,
          task.locationText,
          task.dueAt ? `Due ${formatDateTime(task.dueAt)}` : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </AppText>
      {task.status === 'blocked' && task.blockedReason ? (
        <AppText tone="danger">Blocked: {task.blockedReason}</AppText>
      ) : null}
    </Card>
  );
}
