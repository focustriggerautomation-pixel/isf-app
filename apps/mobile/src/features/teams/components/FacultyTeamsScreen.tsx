import { Ionicons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { RoleHome } from '@/components/sky';
import { AppText, ResourceView } from '@/components/ui';
import { PressableScale } from '@/components/ui/motion';
import { NotificationBell } from '@/features/announcements';
import { useTasks } from '@/features/tasks';
import { RoleGuide } from '@/navigation/roleGuides';
import { useTheme } from '@/theme';
import { useMyTeams } from '../hooks/useTeams';
import { TeamSummaryCard } from './TeamSummaryCard';

/**
 * Faculty home (canvas "Home: faculty (Supervised teams)"): each supervised team woven to scale,
 * one tap to its tasks, and a reminder of the finished work waiting for their review (§3.3).
 */
export function FacultyTeamsScreen() {
  const router = useRouter();
  const { colors, radii, spacing } = useTheme();
  const teams = useMyTeams('faculty');
  const coordinated = useTasks({ kind: 'coordinated' });
  const waiting = useMemo(
    () => (coordinated.data ?? []).filter((t) => t.status === 'submitted').length,
    [coordinated.data],
  );
  return (
    <RoleHome
      variant="compact"
      seed="faculty-home"
      eyebrow="Faculty coordinator"
      title="Supervised teams"
      subtitle="Tap a team to see its tasks"
      headerRight={<NotificationBell />}
      onRefresh={() => {
        teams.refresh();
        coordinated.refresh();
      }}
    >
      <RoleGuide role="faculty" />
      <ResourceView
        resource={teams}
        isEmpty={(t) => t.length === 0}
        empty={{
          icon: 'people-circle-outline',
          title: 'No supervision assignments yet',
          message: 'Super Admin assigns faculty coordinators to teams.',
        }}
      >
        {(list) =>
          list.map((team) => (
            <TeamSummaryCard
              key={team.id}
              team={team}
              onPress={() => router.push(`/(faculty)/team-tasks?teamId=${team.id}` as Href)}
            />
          ))
        }
      </ResourceView>
      {waiting > 0 ? (
        <PressableScale
          accessibilityRole="button"
          onPress={() => router.push('/(faculty)/reviews' as Href)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.md,
            minHeight: 48,
            paddingHorizontal: spacing.lg,
            paddingVertical: spacing.md,
            borderRadius: radii.md,
            backgroundColor: colors.surfaceAlt,
          }}
        >
          <View style={{ width: 9, height: 9, transform: [{ rotate: '45deg' }], backgroundColor: colors.cta }} />
          <AppText variant="label" style={{ flex: 1 }}>
            {waiting} finished task{waiting === 1 ? ' is' : 's are'} waiting for your review
          </AppText>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </PressableScale>
      ) : null}
    </RoleHome>
  );
}
