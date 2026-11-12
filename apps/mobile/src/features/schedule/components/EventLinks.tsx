import { useRouter, type Href } from 'expo-router';
import { ListRow, SectionHeader } from '@/components/ui';
import { useSession } from '@/features/auth';
import { ROLE_GROUP } from '@/navigation/roles';

/** Links to the shared event screens available to every role. */
export function EventLinks({ title = 'Event information' }: { title?: string }) {
  const { role } = useSession();
  const router = useRouter();
  const go = (name: string) => router.push(`/${ROLE_GROUP[role]}/${name}` as Href);
  return (
    <>
      <SectionHeader title={title} />
      {role !== 'visitor' ? (
        <ListRow
          title="Schedule"
          subtitle="Published programme (IST)"
          icon="calendar-outline"
          swatch="gold"
          onPress={() => go('schedule')}
        />
      ) : null}
      <ListRow
        title="Announcements"
        subtitle="Latest updates from organisers"
        icon="megaphone-outline"
        swatch="clay"
        onPress={() => go('announcements')}
      />
      <ListRow
        title="Venues, helpdesk & FAQs"
        subtitle="Where to go and who to ask"
        icon="information-circle-outline"
        swatch="forest"
        onPress={() => go('info')}
      />
    </>
  );
}
