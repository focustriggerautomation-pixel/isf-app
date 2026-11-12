import { useRouter, type Href } from 'expo-router';
import { useMemo } from 'react';
import { ResourceView, SectionHeader } from '@/components/ui';
import { useSession } from '@/features/auth';
import { ROLE_GROUP } from '@/navigation/roles';
import { useTasks } from '../hooks/useTasks';
import { isOverdue } from '../models';
import { TaskCard } from './TaskCard';

/** Blocked and overdue tasks a coordinator should act on (§11.3). */
export function BlockedTasksSection() {
  const { role } = useSession();
  const router = useRouter();
  const tasks = useTasks({ kind: 'coordinated' });
  const attention = useMemo(
    () => (tasks.data ?? []).filter((t) => t.status === 'blocked' || isOverdue(t)),
    [tasks.data],
  );
  return (
    <>
      <SectionHeader title="Blocked or overdue tasks" />
      <ResourceView
        resource={{ ...tasks, data: tasks.data === undefined ? undefined : attention }}
        isEmpty={(l) => l.length === 0}
        empty={{ icon: 'checkmark-circle-outline', title: 'Nothing blocked or overdue' }}
      >
        {(l) =>
          l.map((t) => (
            <TaskCard
              key={t.id}
              task={t}
              showTeam
              onPress={() => router.push(`/${ROLE_GROUP[role]}/task/${t.id}` as Href)}
            />
          ))
        }
      </ResourceView>
    </>
  );
}
