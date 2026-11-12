import { useRouter, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { View } from 'react-native';
import { DASHBOARD_DEFINITIONS, type DashboardStats } from '@isf/shared';
import { SheetCard, SheetSection } from '@/components/home';
import { RoleHome, WovenStrip } from '@/components/sky';
import { AppText, Badge, Card, ResourceView, SectionHeader } from '@/components/ui';
import { PressableScale } from '@/components/ui/motion';
import { useEventInfo } from '@/features/schedule';
import { NotificationBell } from '@/features/announcements';
import { RoleGuide } from '@/navigation/roleGuides';
import { formatDateTime, formatTime } from '@/lib/time';
import { SKY, useTheme, type SwatchName } from '@/theme';
import { useDashboard } from '../hooks/useAdmin';

/**
 * A white figure card: a dot in its section's colour, the number, then what it
 * counts. A non-zero `tone` figure is drawn in that colour with an outline.
 */
function Stat({
  label,
  value,
  hint,
  tone,
  swatch,
}: {
  label: string;
  value: number;
  hint: string;
  tone?: 'danger' | 'warning';
  swatch: SwatchName;
}) {
  const { colors, spacing, radii, shadows } = useTheme();
  const alert = !!tone && value > 0;
  const section = colors.swatches[swatch];
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}. ${hint}`}
      style={{
        flexBasis: '47%',
        flexGrow: 1,
        padding: spacing.lg,
        borderRadius: radii.lg,
        borderCurve: 'continuous',
        backgroundColor: colors.surface,
        borderWidth: alert ? 1.5 : 1,
        borderColor: alert ? colors[tone] : colors.border,
        boxShadow: shadows.card,
        gap: spacing.xxs,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View style={{ width: 8, height: 8, borderRadius: radii.pill, backgroundColor: section.solid }} />
        <AppText variant="label" style={{ flex: 1 }}>
          {label}
        </AppText>
      </View>
      <AppText variant="figure" style={{ color: alert ? colors[tone] : colors.text }}>
        {value}
      </AppText>
      <AppText variant="caption" tone="muted">
        {hint}
      </AppText>
    </View>
  );
}

function Grid({ children }: { children: ReactNode }) {
  const { spacing } = useTheme();
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>{children}</View>;
}

function Overview({ stats }: { stats: DashboardStats }) {
  const { spacing } = useTheme();
  const router = useRouter();
  const d = DASHBOARD_DEFINITIONS;
  return (
    <View style={{ gap: spacing.md }}>
      <AppText variant="caption" tone="muted">
        Figures as of {formatDateTime(stats.generatedAt)}. Pull down to refresh.
      </AppText>
      <SectionHeader title="Registrations" />
      <Grid>
        <Stat swatch="terracotta" label="Registrations" value={stats.registrations.total} hint={d.registrations} />
        <Stat swatch="terracotta" label="Approved" value={stats.registrations.approved} hint={d.approved} />
        <Stat
          swatch="terracotta"
          label="Awaiting decision"
          value={stats.registrations.pending}
          hint={d.pending}
          tone="warning"
        />
        <Stat swatch="terracotta" label="Checked in" value={stats.registrations.checkedIn} hint={d.checkedIn} />
      </Grid>
      <SectionHeader title="Volunteers and tasks" />
      <Grid>
        <Stat swatch="forest" label="Active volunteers" value={stats.volunteers.active} hint={d.activeVolunteers} />
        <Stat swatch="forest" label="Open tasks" value={stats.tasks.open} hint={d.openTasks} />
        <Stat swatch="forest" label="Overdue" value={stats.tasks.overdue} hint={d.overdueTasks} tone="danger" />
        <Stat swatch="forest" label="Blocked" value={stats.tasks.blocked} hint={d.blockedTasks} tone="danger" />
        <Stat
          swatch="forest"
          label="Awaiting review"
          value={stats.tasks.awaitingReview}
          hint={d.awaitingReview}
          tone="warning"
        />
        <Stat swatch="forest" label="Completed" value={stats.tasks.completed} hint={d.completedTasks} />
      </Grid>
      <SectionHeader title="Assistance" />
      <Grid>
        <Stat
          swatch="clay"
          label="Pending requests"
          value={stats.assistance.pending}
          hint={d.pendingAssistance}
          tone="warning"
        />
        <Stat swatch="clay" label="Escalated" value={stats.assistance.escalated} hint={d.escalated} tone="danger" />
      </Grid>
      <SectionHeader title="Teams" />
      <AppText variant="caption" tone="muted">
        Members: {d.members} Staffing: {d.staffingRequests}
      </AppText>
      {stats.teams.map((t) => (
        <Card
          key={t.teamId}
          onPress={() => router.push(`/(admin)/team/${t.teamId}` as Href)}
          accessibilityLabel={`${t.name}: ${t.openTasks} open, ${t.overdueTasks} overdue, ${t.blockedTasks} blocked`}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <AppText variant="heading" style={{ flex: 1 }}>
              {t.name}
            </AppText>
            {t.status === 'inactive' ? <Badge label="INACTIVE" /> : null}
          </View>
          <AppText variant="caption" tone="muted">
            {t.members} members
          </AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            <Badge label={`${t.openTasks} OPEN`} tone="info" />
            <Badge label={`${t.overdueTasks} OVERDUE`} tone={t.overdueTasks ? 'danger' : 'neutral'} />
            <Badge label={`${t.blockedTasks} BLOCKED`} tone={t.blockedTasks ? 'danger' : 'neutral'} />
            <Badge label={`${t.completedTasks} DONE`} tone="success" />
            {t.staffingRequests ? <Badge label={`${t.staffingRequests} NEED STAFF`} tone="warning" /> : null}
          </View>
        </Card>
      ))}
    </View>
  );
}

type Urgency = 'critical' | 'danger' | 'warn' | 'review' | 'calm';

/** One line of "Needs you": a count in a tinted square, what it counts, and where to act on it. */
function NeedRow({
  n,
  label,
  urgency,
  onPress,
  last,
}: {
  n: number;
  label: string;
  urgency: Urgency;
  onPress?: () => void;
  last: boolean;
}) {
  const { colors, spacing } = useTheme();
  const box = {
    critical: { bg: colors.danger, fg: colors.surface },
    danger: { bg: colors.dangerBg, fg: colors.danger },
    warn: { bg: colors.swatches.terracotta.tint, fg: colors.swatches.terracotta.ink },
    review: { bg: colors.warningBg, fg: colors.warning },
    calm: { bg: colors.successBg, fg: colors.success },
  }[n === 0 ? 'calm' : urgency];
  return (
    <PressableScale
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${n} ${label}`}
      disabled={!onPress}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        minHeight: 48,
        borderBottomWidth: last ? 0 : 1,
        borderColor: colors.border,
      }}
    >
      <View
        style={{
          minWidth: 30,
          height: 28,
          paddingHorizontal: 6,
          borderRadius: 7,
          backgroundColor: box.bg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <AppText style={{ color: box.fg, fontFamily: 'Inter_700Bold', fontSize: 15, fontVariant: ['tabular-nums'] }}>
          {n}
        </AppText>
      </View>
      <AppText variant="label" style={{ flex: 1, fontSize: 15, fontFamily: 'Inter_500Medium' }}>
        {label}
      </AppText>
      {onPress ? <Ionicons name="chevron-forward" size={18} color={colors.textMuted} /> : null}
    </PressableScale>
  );
}

/** Registration figures woven to scale against the total (canvas "Event pulse"). */
function Pulse({ stats }: { stats: DashboardStats }) {
  const { colors, spacing } = useTheme();
  const total = Math.max(1, stats.registrations.total);
  const FULL = 168;
  const rows = [
    { label: 'Registrations', n: stats.registrations.total, color: SKY.forest, key: 'reg' },
    { label: 'Approved', n: stats.registrations.approved, color: colors.swatches.forest.solid, key: 'app' },
    { label: 'Checked in', n: stats.registrations.checkedIn, color: SKY.ember, key: 'chk' },
  ];
  return (
    <SheetCard style={{ gap: spacing.sm }}>
      {rows.map((r) => (
        <View
          key={r.key}
          accessible
          accessibilityLabel={`${r.label}: ${r.n}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
        >
          <AppText variant="caption" tone="muted" style={{ width: 96, fontSize: 13 }}>
            {r.label}
          </AppText>
          <View style={{ flex: 1 }}>
            <WovenStrip
              seed={r.key}
              width={Math.max(4, Math.round((FULL * r.n) / total))}
              segments={[{ n: Math.max(1, r.n), color: r.color }]}
            />
          </View>
          <AppText variant="label" style={{ fontVariant: ['tabular-nums'] }}>
            {r.n.toLocaleString('en-IN')}
          </AppText>
        </View>
      ))}
      <AppText variant="caption" tone="muted" style={{ marginTop: spacing.xs }}>
        {stats.volunteers.active} active volunteers · {stats.tasks.open} open tasks · {stats.tasks.completed} completed
        · {stats.assistance.pending} pending requests
      </AppText>
    </SheetCard>
  );
}

const QUICK: { label: string; icon: ComponentProps<typeof Ionicons>['name']; path: string }[] = [
  { label: 'Invite a person', icon: 'person-add-outline', path: '/(admin)/invite' },
  { label: 'Registrations', icon: 'clipboard-outline', path: '/(admin)/registrations' },
  { label: 'Announce', icon: 'megaphone-outline', path: '/(admin)/announcement-form' },
  { label: 'Teams', icon: 'people-outline', path: '/(admin)/teams' },
];

/**
 * Super Admin home (canvas "Home: super admin (Dashboard)"): four quick actions, what needs a
 * decision now (most urgent first), the event's pulse woven to scale, then every figure with its
 * documented definition (§10.1). Live counts computed on the server.
 */
export function DashboardScreen() {
  const stats = useDashboard();
  const info = useEventInfo();
  const router = useRouter();
  const { colors, radii, spacing } = useTheme();
  const go = (path: string) => () => router.push(path as Href);
  const s = stats.data;
  const asOf = s ? ` · Figures as of ${formatTime(s.generatedAt)}` : '';
  const needs = s
    ? [
        { n: s.assistance.escalated, label: 'Escalated assistance requests', urgency: 'critical' as const },
        { n: s.tasks.blocked, label: 'Blocked tasks', urgency: 'danger' as const, path: '/(admin)/tasks' },
        { n: s.tasks.overdue, label: 'Overdue tasks', urgency: 'warn' as const, path: '/(admin)/tasks' },
        {
          n: s.registrations.pending,
          label: 'Registrations awaiting decision',
          urgency: 'review' as const,
          path: '/(admin)/registrations',
        },
        {
          n: s.tasks.awaitingReview,
          label: 'Tasks awaiting review',
          urgency: 'review' as const,
          path: '/(admin)/tasks',
        },
      ]
    : [];
  return (
    <RoleHome
      variant="compact"
      seed="admin-home"
      eyebrow="Super admin"
      title="Dashboard"
      subtitle={`${info.data?.name ?? 'The event'}${asOf}`}
      headerRight={<NotificationBell />}
      onRefresh={stats.refresh}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {QUICK.map((q) => (
          <PressableScale
            key={q.label}
            accessibilityRole="button"
            accessibilityLabel={q.label}
            onPress={go(q.path)}
            style={{ alignItems: 'center', gap: 6, minWidth: 72, minHeight: 48 }}
          >
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: radii.md,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name={q.icon} size={21} color={colors.text} />
            </View>
            <AppText variant="caption" style={{ fontSize: 12, color: colors.text, fontFamily: 'Inter_500Medium' }}>
              {q.label}
            </AppText>
          </PressableScale>
        ))}
      </View>
      <ResourceView resource={stats} loadingLabel="Counting…">
        {(data) => (
          <View style={{ gap: spacing.md }}>
            <SheetSection title="Needs you" right="Most urgent first">
              {needs.map((r, i) => (
                <NeedRow
                  key={r.label}
                  n={r.n}
                  label={r.label}
                  urgency={r.urgency}
                  onPress={r.path ? go(r.path) : undefined}
                  last={i === needs.length - 1}
                />
              ))}
            </SheetSection>
            <Pulse stats={data} />
            <RoleGuide role="super_admin" />
            <SheetSection title="All figures">
              <Overview stats={data} />
            </SheetSection>
          </View>
        )}
      </ResourceView>
    </RoleHome>
  );
}
