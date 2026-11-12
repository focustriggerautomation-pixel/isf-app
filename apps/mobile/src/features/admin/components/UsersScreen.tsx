import { useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { ROLE_LABELS, ROLES, STAFF_ROLES, type Role } from '@isf/shared';
import { AppText, Banner, Button, ChipGroup, ListRow, ResourceView, Screen, TextField } from '@/components/ui';
import { useUsers } from '../hooks/useAdmin';
import { USERS_PAGE } from '../repository';

type RoleFilter = Role | 'staff' | 'all';

const FILTERS: { value: RoleFilter; label: string }[] = [
  { value: 'staff', label: 'All staff' },
  ...ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] })),
  { value: 'all', label: 'Everyone' },
];

const rolesFor = (f: RoleFilter): readonly Role[] | null => (f === 'all' ? null : f === 'staff' ? STAFF_ROLES : [f]);

/** Super Admin: account directory with role filter and search (§10.2). */
export function UsersScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState<RoleFilter>('staff');
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  // A full e-mail address is looked up on the server, so any account can be found.
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(term) ? term : null;
  const users = useUsers(email ? null : rolesFor(filter), email);
  const filtered = useMemo(
    () =>
      (users.data ?? []).filter(
        (u) => email || !term || u.displayName.toLowerCase().includes(term) || u.email.toLowerCase().includes(term),
      ),
    [users.data, term, email],
  );
  const capped = !email && (users.data?.length ?? 0) >= USERS_PAGE;

  return (
    <Screen title="People" subtitle="Accounts, roles and teams" onRefresh={users.refresh}>
      <Button
        label="Invite a person"
        icon="person-add-outline"
        onPress={() => router.push('/(admin)/invite' as Href)}
        testID="invite-user"
      />
      <TextField
        label="Search by name or e-mail"
        value={search}
        onChangeText={setSearch}
        autoCapitalize="none"
        hint="Type a full e-mail address to find any account"
      />
      {email ? null : (
        <ChipGroup options={FILTERS} selected={[filter]} onToggle={setFilter} accessibilityLabel="Filter by role" />
      )}
      {capped ? (
        <Banner
          tone="info"
          title={`Showing the first ${USERS_PAGE} accounts`}
          message="Narrow the role filter or search by full e-mail address."
        />
      ) : null}
      <ResourceView
        resource={{ ...users, data: users.data ? filtered : undefined }}
        isEmpty={(l) => l.length === 0}
        empty={{ icon: 'people-outline', title: term ? 'No matching people' : 'No accounts with this role' }}
      >
        {(list) => (
          <>
            {list.map((u) => (
              <ListRow
                key={u.uid}
                title={u.displayName || u.email}
                subtitle={`${ROLE_LABELS[u.role]}${u.accountStatus === 'suspended' ? ' · Suspended' : ''}`}
                meta={u.email}
                icon={u.accountStatus === 'suspended' ? 'lock-closed-outline' : 'person-circle-outline'}
                onPress={() => router.push(`/(admin)/user/${u.uid}` as Href)}
                testID={`user-row-${u.uid}`}
              />
            ))}
            <AppText variant="caption" tone="muted">
              Visitor registrations are managed under More → Registrations.
            </AppText>
          </>
        )}
      </ResourceView>
    </Screen>
  );
}
