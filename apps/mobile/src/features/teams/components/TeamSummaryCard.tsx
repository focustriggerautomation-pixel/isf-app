import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { View } from 'react-native';
import { CountChip, SheetCard, type ChipTone } from '@/components/home';
import { WovenStrip } from '@/components/sky';
import { AppText } from '@/components/ui';
import { isOverdue, useTasks } from '@/features/tasks';
import { SKY, useTheme } from '@/theme';
import type { TeamModel } from '../models';

/** Team task counts with plain definitions (§10.1). */
export function useTeamStats(teamId: string) {
  const tasks = useTasks({ kind: 'team', teamId });
  const stats = useMemo(() => {
    const list = tasks.data ?? [];
    const overdue = list.filter((t) => isOverdue(t)).length;
    const blocked = list.filter((t) => t.status === 'blocked').length;
    const review = list.filter((t) => t.status === 'submitted').length;
    const open = list.filter((t) => !['completed', 'cancelled', 'draft'].includes(t.status)).length;
    const done = list.filter((t) => t.status === 'completed').length;
    return { open, review, blocked, overdue, done };
  }, [tasks.data]);
  return { stats, refresh: tasks.refresh };
}

/**
 * A team at a glance (canvas team card): its size, the work woven to scale (open in moss, to review
 * in gold, blocked in red, overdue in ember, done in forest) and the counts that are not zero.
 */
export function TeamSummaryCard({ team, onPress }: { team: TeamModel; onPress?: () => void }) {
  const { colors, spacing } = useTheme();
  const { stats } = useTeamStats(team.id);
  // Open work that is neither waiting for review, blocked nor late.
  const steady = Math.max(0, stats.open - stats.review - stats.blocked - stats.overdue);
  const chips: { n: number; label: string; tone: ChipTone }[] = [
    { n: stats.open, label: 'open', tone: 'open' },
    { n: stats.review, label: 'to review', tone: 'review' },
    { n: stats.blocked, label: 'blocked', tone: 'blocked' },
    { n: stats.overdue, label: 'overdue', tone: 'overdue' },
    { n: stats.done, label: 'done', tone: 'done' },
  ];
  const leads = team.leadUserIds.length;
  return (
    <SheetCard
      onPress={onPress}
      accessibilityLabel={`${team.name}: ${stats.open} open tasks, ${stats.review} to review, ${stats.blocked} blocked, ${stats.overdue} overdue, ${stats.done} done`}
      style={{ gap: spacing.sm }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <AppText variant="heading" style={{ fontSize: 16, lineHeight: 21 }}>
            {team.name}
          </AppText>
          <AppText variant="caption" tone="muted">
            {team.memberUserIds.length} member{team.memberUserIds.length === 1 ? '' : 's'} · {leads} lead
            {leads === 1 ? '' : 's'}
          </AppText>
        </View>
        {onPress ? <Ionicons name="chevron-forward" size={18} color={colors.textMuted} /> : null}
      </View>
      {chips.some((c) => c.n > 0) ? (
        <WovenStrip
          seed={team.id}
          segments={[
            { n: steady, color: colors.swatches.forest.solid },
            { n: stats.review, color: SKY.turmeric },
            { n: stats.blocked, color: colors.danger },
            { n: stats.overdue, color: SKY.ember },
            { n: stats.done, color: SKY.forest },
          ]}
        />
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {chips
          .filter((c) => c.n > 0)
          .map((c) => (
            <CountChip key={c.label} label={`${c.n} ${c.label}`} tone={c.tone} />
          ))}
        {chips.every((c) => c.n === 0) ? (
          <AppText variant="caption" tone="muted">
            No tasks yet
          </AppText>
        ) : null}
      </View>
    </SheetCard>
  );
}
