import { useRouter, type Href } from 'expo-router';
import { View } from 'react-native';
import { LinkTile, NewsRow, SheetSection } from '@/components/home';
import { AppText, ResourceView } from '@/components/ui';
import { PressableScale } from '@/components/ui/motion';
import { useSession } from '@/features/auth';
import { ROLE_GROUP } from '@/navigation/roles';
import { useTheme } from '@/theme';
import { useAnnouncements } from '../hooks/useAnnouncements';

/** "1 h", "25 min", "3 d" since an instant. */
export function shortAgo(iso: string, now: number = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h`;
  return `${Math.round(minutes / 1440)} d`;
}

/** Latest three announcements on a home sheet (canvas "Latest"), with a link to the full list. */
export function LatestAnnouncements() {
  const { role } = useSession();
  const router = useRouter();
  const { colors } = useTheme();
  const announcements = useAnnouncements(role);
  const all = () => router.push(`/${ROLE_GROUP[role]}/announcements` as Href);
  return (
    <SheetSection
      title="Latest"
      right={
        <PressableScale accessibilityRole="button" onPress={all} style={{ minHeight: 44, justifyContent: 'center' }}>
          <AppText variant="label" style={{ color: colors.primary }}>
            All announcements
          </AppText>
        </PressableScale>
      }
    >
      <ResourceView
        resource={announcements}
        isEmpty={(a) => a.length === 0}
        empty={{ icon: 'megaphone-outline', title: 'No announcements yet' }}
      >
        {(list) => (
          <View>
            {list.slice(0, 3).map((a, i, shown) => (
              <NewsRow
                key={a.id}
                title={a.title}
                body={a.body}
                meta={shortAgo(a.publishedAt)}
                important={a.priority === 'important'}
                last={i === shown.length - 1}
                onPress={all}
              />
            ))}
          </View>
        )}
      </ResourceView>
    </SheetSection>
  );
}

/** The announcements tile (canvas: "Announcements · No announcements yet"). */
export function AnnouncementsTile() {
  const { role } = useSession();
  const router = useRouter();
  const announcements = useAnnouncements(role);
  const latest = announcements.data?.[0];
  return (
    <LinkTile
      title="Announcements"
      subtitle={latest ? latest.title : announcements.status === 'loading' ? 'Loading…' : 'No announcements yet'}
      onPress={() => router.push(`/${ROLE_GROUP[role]}/announcements` as Href)}
    />
  );
}
