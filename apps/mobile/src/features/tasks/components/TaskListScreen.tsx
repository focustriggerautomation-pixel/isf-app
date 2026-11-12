import { useRouter, type Href } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { canManageTeamTasks, isSuperAdmin, type TaskStatus } from '@isf/shared';
import { Button, ChipGroup, ResourceView, Screen } from '@/components/ui';
import { useSession } from '@/features/auth';
import { ROLE_GROUP } from '@/navigation/roles';
import { useTasks } from '../hooks/useTasks';
import { isOverdue, type TaskModel, type TaskScope } from '../models';
import { TaskCard } from './TaskCard';

/**
 * Few filters on purpose: blocked and overdue work is badged and sorted to
 * the top of "To do", so it needs no tab of its own. "In review" only shows
 * while something is waiting for review.
 */
type Filter = 'active' | 'review' | 'done' | 'all';
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'active', label: 'To do' },
  { value: 'review', label: 'In review' },
  { value: 'done', label: 'Done' },
  { value: 'all', label: 'All' },
];
const ACTIVE: readonly TaskStatus[] = ['draft', 'assigned', 'accepted', 'in_progress', 'blocked', 'submitted'];

function matches(t: TaskModel, f: Filter) {
  switch (f) {
    case 'active':
      return ACTIVE.includes(t.status);
    case 'review':
      return t.status === 'submitted';
    case 'done':
      return t.status === 'completed' || t.status === 'cancelled';
    case 'all':
      return true;
  }
}

const rank: Record<TaskStatus, number> = {
  blocked: 0,
  submitted: 1,
  in_progress: 2,
  accepted: 3,
  assigned: 4,
  draft: 5,
  completed: 6,
  cancelled: 7,
};

interface TaskListScreenProps {
  title: string;
  scope: TaskScope;
  /** Team used for "New task" (leads); Super Admin picks in the form. */
  createForTeam?: string | null;
  initialFilter?: Filter;
  showBack?: boolean;
  /** Controls shown above the list, e.g. the lead's team picker. */
  header?: ReactNode;
  /** Header corner, e.g. the notification bell; "New task" takes it when the user can create. */
  headerRight?: ReactNode;
  subtitle?: string;
}

export function TaskListScreen({
  title,
  scope,
  createForTeam,
  initialFilter = 'active',
  showBack,
  header,
  headerRight,
  subtitle,
}: TaskListScreenProps) {
  const session = useSession();
  const router = useRouter();
  const group = ROLE_GROUP[session.role];
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const tasks = useTasks(scope);
  const actor = { uid: session.uid, role: session.role, caps: session.caps, scope: session.scope };
  const canCreate = isSuperAdmin(actor) || (!!createForTeam && canManageTeamTasks(actor, createForTeam));
  const list = useMemo(
    () =>
      (tasks.data ?? [])
        .filter((t) => matches(t, filter))
        .sort(
          (a, b) =>
            rank[a.status] - rank[b.status] ||
            Number(isOverdue(b)) - Number(isOverdue(a)) ||
            (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9'),
        ),
    [tasks.data, filter],
  );
  // Counts on the chips show at a glance where the work is.
  const filters = useMemo(
    () =>
      FILTERS.flatMap((f) => {
        const n = (tasks.data ?? []).filter((t) => matches(t, f.value)).length;
        if (f.value === 'review' && n === 0 && filter !== 'review') return [];
        return [{ value: f.value, label: n && f.value !== 'all' ? `${f.label} (${n})` : f.label }];
      }),
    [tasks.data, filter],
  );

  return (
    <Screen
      title={title}
      subtitle={subtitle}
      onRefresh={tasks.refresh}
      showBack={showBack}
      testID="task-list"
      headerRight={
        canCreate ? (
          <Button
            label="New task"
            icon="add"
            fullWidth={false}
            onPress={() => router.push(`/${group}/task-form${createForTeam ? `?teamId=${createForTeam}` : ''}` as Href)}
          />
        ) : (
          headerRight
        )
      }
    >
      {header}
      <ChipGroup options={filters} selected={[filter]} onToggle={setFilter} accessibilityLabel="Filter tasks" />
      <ResourceView
        resource={{ ...tasks, data: tasks.data === undefined ? undefined : list }}
        isEmpty={(l) => l.length === 0}
        empty={{
          icon: 'checkbox-outline',
          title: 'No tasks here',
          message: 'Tasks assigned to this view will appear here.',
        }}
        loadingLabel="Loading tasks…"
      >
        {(l) =>
          l.map((t) => (
            <TaskCard
              key={t.id}
              task={t}
              showTeam={scope.kind !== 'team'}
              onPress={() => router.push(`/${group}/task/${t.id}` as Href)}
            />
          ))
        }
      </ResourceView>
    </Screen>
  );
}
