import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { TEAMS } from '@isf/shared';
import { ChipGroup } from '@/components/ui';
import { useSession } from '@/features/auth';
import { TaskListScreen } from './TaskListScreen';

const teamName = (id: string) => TEAMS.find((t) => t.id === id)?.name ?? id;

/** Volunteer: tasks assigned to me (cached offline), on the woven home (canvas "Home: volunteer"). */
export { VolunteerHomeScreen as MyTasksScreen } from './VolunteerHomeScreen';

/** Super Admin: every task, with creation. */
export const AllTasksScreen = () => <TaskListScreen title="All tasks" scope={{ kind: 'all' }} />;

/** Faculty: tasks of one supervised team (opened from Teams). */
export function TeamTasksScreen() {
  const { teamId } = useLocalSearchParams<{ teamId: string }>();
  return (
    <TaskListScreen
      title={teamName(teamId ?? '')}
      scope={{ kind: 'team', teamId: teamId ?? '' }}
      showBack
      initialFilter="all"
    />
  );
}

/** Team Lead: tasks of the team(s) they lead, or their own. */
export function LeadTasksScreen() {
  const { scope } = useSession();
  const options = [
    ...scope.leadTeamIds.map((t) => ({ value: t, label: teamName(t) })),
    { value: 'mine', label: 'Assigned to me' },
  ];
  // Derived, not seeded: the session scope may arrive after the first render.
  const [picked, setSelected] = useState<string | null>(null);
  const selected = picked && options.some((o) => o.value === picked) ? picked : (options[0]?.value ?? 'mine');
  return (
    <TaskListScreen
      key={selected}
      title="Team tasks"
      scope={selected === 'mine' ? { kind: 'mine' } : { kind: 'team', teamId: selected }}
      createForTeam={selected === 'mine' ? null : selected}
      header={
        options.length > 1 ? (
          <ChipGroup options={options} selected={[selected]} onToggle={setSelected} accessibilityLabel="Which tasks" />
        ) : null
      }
    />
  );
}
