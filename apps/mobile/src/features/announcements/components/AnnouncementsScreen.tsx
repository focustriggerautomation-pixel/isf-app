import { ResourceView, Screen } from '@/components/ui';
import { useSession } from '@/features/auth';
import { useAnnouncements } from '../hooks/useAnnouncements';
import { AnnouncementCard } from './AnnouncementCard';

export function AnnouncementsScreen({ showBack = true }: { showBack?: boolean }) {
  const { role } = useSession();
  const announcements = useAnnouncements(role);
  return (
    <Screen title="Announcements" showBack={showBack} onRefresh={announcements.refresh} testID="announcements-screen">
      <ResourceView
        resource={announcements}
        loadingLabel="Loading announcements…"
        isEmpty={(a) => a.length === 0}
        empty={{ icon: 'megaphone-outline', title: 'No announcements yet' }}
      >
        {(list) => list.map((a) => <AnnouncementCard key={a.id} announcement={a} />)}
      </ResourceView>
    </Screen>
  );
}
