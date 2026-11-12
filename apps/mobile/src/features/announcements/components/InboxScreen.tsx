import { useRouter, type Href } from 'expo-router';
import { useMemo } from 'react';
import { Badge, ListRow, ResourceView, Screen } from '@/components/ui';
import { useSession } from '@/features/auth';
import { cacheKey, useCachedLiveQuery } from '@/lib/offline';
import { formatDateTime } from '@/lib/time';
import { ROLE_GROUP } from '@/navigation/roles';
import { inboxRepository, type InboxItemModel } from '../inboxRepository';

/** Where a notification leads, per role (details are always re-read from the database). */
function targetFor(item: InboxItemModel, group: string): string | null {
  switch (item.entityType) {
    case 'registration':
      return group === '(admin)'
        ? `/(admin)/registration/${item.entityId}`
        : group === '(visitor)'
          ? '/(visitor)/home'
          : null;
    case 'task':
      return item.entityId ? `/${group}/task/${item.entityId}` : null;
    case 'assistanceRequest':
      return group === '(visitor)'
        ? '/(visitor)/help'
        : group === '(volunteer)'
          ? '/(volunteer)/visitors'
          : group === '(desk)'
            ? '/(desk)/assist'
            : null;
    case 'shift':
      return `/${group}/shifts`;
    case 'jury_round':
      return !item.entityId
        ? null
        : group === '(jury)'
          ? `/(jury)/round/${item.entityId}`
          : group === '(admin)'
            ? `/(admin)/jury/${item.entityId}`
            : null;
    default:
      return item.type === 'announcement' || item.type === 'schedule_changed' ? `/${group}/announcements` : null;
  }
}

export function InboxScreen() {
  const { uid, role } = useSession();
  const router = useRouter();
  const subscribe = useMemo(() => inboxRepository.subscribe(uid), [uid]);
  const inbox = useCachedLiveQuery({ cacheKey: cacheKey(uid, 'inbox'), subscribe, deps: [uid] });
  const group = ROLE_GROUP[role];

  return (
    <Screen title="Notifications" showBack onRefresh={inbox.refresh}>
      <ResourceView
        resource={inbox}
        isEmpty={(i) => i.length === 0}
        empty={{ icon: 'notifications-outline', title: 'No notifications yet' }}
      >
        {(items) =>
          items.map((item) => (
            <ListRow
              key={item.id}
              title={item.title}
              subtitle={item.body}
              meta={item.createdAt ? formatDateTime(item.createdAt) : null}
              right={item.read ? null : <Badge label="NEW" tone="info" />}
              onPress={() => {
                if (!item.read) void inboxRepository.markRead(uid, item.id).catch(() => undefined);
                const target = targetFor(item, group);
                if (target) router.push(target as Href);
              }}
            />
          ))
        }
      </ResourceView>
    </Screen>
  );
}
