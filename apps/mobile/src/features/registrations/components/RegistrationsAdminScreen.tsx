import { useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  REGISTRATION_CATEGORY_LABELS,
  REGISTRATION_STATUS_LABELS,
  REGISTRATION_STATUSES,
  type RegistrationStatus,
} from '@isf/shared';
import { AppText, ChipGroup, ListRow, RegistrationStatusBadge, ResourceView, Screen, TextField } from '@/components/ui';
import { REGISTRATION_LIST_MAX, useRegistrationList } from '../hooks/useRegistrations';
import { ImportCsvCard } from './ImportCsvCard';

/** Super Admin registration review list with status filter and CSV import (§10.1, §10.6). */
export function RegistrationsAdminScreen() {
  const router = useRouter();
  const [status, setStatus] = useState<RegistrationStatus | 'all'>('submitted');
  const [search, setSearch] = useState('');
  // One live list for every status; the filter and the search run on the device (instant).
  const list = useRegistrationList();
  const counts = useMemo(() => {
    const byStatus = new Map<RegistrationStatus, number>();
    for (const r of list.data ?? []) byStatus.set(r.status, (byStatus.get(r.status) ?? 0) + 1);
    return byStatus;
  }, [list.data]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (list.data ?? []).filter(
      (r) =>
        (status === 'all' || r.status === status) &&
        (!q || r.fullName.toLowerCase().includes(q) || r.referenceCode.toLowerCase().includes(q)),
    );
  }, [list.data, search, status]);
  const loaded = list.data?.length ?? 0;
  const label = (text: string, n: number | undefined) => (list.data === undefined ? text : `${text} (${n ?? 0})`);

  return (
    <Screen title="Registrations" showBack onRefresh={list.refresh}>
      <ChipGroup
        options={[
          { value: 'all' as const, label: label('All', loaded) },
          ...REGISTRATION_STATUSES.map((s) => ({
            value: s,
            label: label(REGISTRATION_STATUS_LABELS[s], counts.get(s)),
          })),
        ]}
        selected={[status]}
        onToggle={setStatus}
        accessibilityLabel="Filter by status"
      />
      <TextField label="Search loaded results" value={search} onChangeText={setSearch} placeholder="Name or ISF26-…" />
      {loaded >= REGISTRATION_LIST_MAX ? (
        <AppText tone="muted" variant="caption">
          Showing the newest {REGISTRATION_LIST_MAX} registrations. Search by reference at the desk for older ones.
        </AppText>
      ) : null}
      <ResourceView
        resource={{ ...list, data: list.data === undefined ? undefined : filtered }}
        isEmpty={(r) => r.length === 0}
        empty={{ icon: 'id-card-outline', title: 'No registrations here' }}
      >
        {(rows) =>
          rows.map((r) => (
            <ListRow
              key={r.id}
              title={r.fullName}
              subtitle={`${REGISTRATION_CATEGORY_LABELS[r.category]} · ${r.referenceCode}`}
              meta={r.syncStatus === 'conflict' ? 'Source conflict — needs review' : r.organisation}
              right={<RegistrationStatusBadge status={r.status} />}
              onPress={() => router.push(`/(admin)/registration/${r.id}` as Href)}
            />
          ))
        }
      </ResourceView>
      <ImportCsvCard />
    </Screen>
  );
}
