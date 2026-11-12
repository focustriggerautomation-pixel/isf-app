import { useState } from 'react';
import { View } from 'react-native';
import { ROLE_LABELS, type Role } from '@isf/shared';
import { AppText, Badge, Card, ChipGroup, ResourceView, Screen } from '@/components/ui';
import { formatDateTime } from '@/lib/time';
import { useTheme } from '@/theme';
import { useAuditLog } from '../hooks/useAdmin';
import type { AuditEntryModel } from '../models';

const FILTERS = [
  { value: 'all', label: 'Everything' },
  { value: 'user', label: 'Accounts' },
  { value: 'registration', label: 'Registrations & check-in' },
  { value: 'assistanceRequest', label: 'Assistance' },
  { value: 'task', label: 'Tasks' },
  { value: 'shift', label: 'Shifts' },
  { value: 'team', label: 'Teams' },
  { value: 'session', label: 'Schedule' },
  { value: 'announcement', label: 'Announcements' },
  { value: 'export', label: 'Exports' },
  { value: 'integrationJob', label: 'Imports' },
] as const;

type Filter = (typeof FILTERS)[number]['value'];

const actorLabel = (role: string) => ROLE_LABELS[role as Role] ?? (role === 'system' ? 'System' : role);

function Entry({ entry }: { entry: AuditEntryModel }) {
  const { spacing } = useTheme();
  const details = Object.entries(entry.details).filter(([, v]) => v !== null && v !== '');
  return (
    <Card>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' }}>
        <AppText variant="label" style={{ flex: 1 }}>
          {entry.action}
        </AppText>
        {entry.result !== 'success' ? <Badge label={entry.result.toUpperCase()} tone="danger" /> : null}
      </View>
      <AppText variant="caption" tone="muted">
        {entry.at ? formatDateTime(entry.at) : 'Pending server time'} · by {actorLabel(entry.actorRole)} ·{' '}
        {entry.entityType} {entry.entityId}
      </AppText>
      {details.map(([k, v]) => (
        <AppText key={k} variant="caption">
          {k}: {String(v)}
        </AppText>
      ))}
    </Card>
  );
}

/** Super Admin: append-only audit history of high-impact actions (§13.4). Read-only. */
export function AuditScreen() {
  const [filter, setFilter] = useState<Filter>('all');
  const log = useAuditLog(filter === 'all' ? null : filter);
  return (
    <Screen title="Audit history" subtitle="Latest 100 entries · read-only" showBack onRefresh={log.refresh}>
      <ChipGroup options={FILTERS} selected={[filter]} onToggle={setFilter} accessibilityLabel="Filter audit entries" />
      <ResourceView
        resource={log}
        isEmpty={(l) => l.length === 0}
        empty={{ icon: 'shield-checkmark-outline', title: 'No entries' }}
      >
        {(list) => list.map((e) => <Entry key={e.id} entry={e} />)}
      </ResourceView>
    </Screen>
  );
}
