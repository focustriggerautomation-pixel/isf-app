import { useRouter, type Href } from 'expo-router';
import { View } from 'react-native';
import { LinkTile } from '@/components/home';
import { RoleHome } from '@/components/sky';
import { AppText } from '@/components/ui';
import { AnnouncementsTile, LatestAnnouncements, NotificationBell } from '@/features/announcements';
import { VolunteerCard } from '@/features/assignments';
import { useSession } from '@/features/auth';
import { useEventInfo } from '@/features/schedule';
import { NextSessionCard } from '@/features/schedule/components/NextSessionCard';
import { eventMoment, longDateTime } from '@/features/schedule/eventMoment';
import { useNow } from '@/lib/time';
import { RoleGuide } from '@/navigation/roleGuides';
import { useTheme } from '@/theme';
import { useMyRegistration } from '../hooks/useRegistrations';
import { RegistrationStatusCard } from './RegistrationStatusCard';

/** Short role words for the hero eyebrow ("KORAPUT MILLET CO. · STARTUP"). */
const ROLE_WORD = { visitor: 'Visitor', startup: 'Startup', speaker: 'Speaker' } as const;

/**
 * Visitor and startup home (canvas "Home: visitor, before the event" and "Home: startup, checked
 * in"): the woven sky with the countdown, then one thing at a time. Before check-in: the way in,
 * the volunteer, and tiles for venues and news. After check-in: the thread tied off, what is on
 * next, and the latest news.
 */
export function VisitorHomeScreen() {
  const session = useSession();
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const reg = useMyRegistration();
  const info = useEventInfo();
  const now = useNow();
  const r = reg.data;
  const checkedIn = r?.checkInStatus === 'checked_in';
  const first = session.displayName.split(' ')[0] ?? '';
  const moment = info.data ? eventMoment(info.data, now) : null;
  const roleWord = ROLE_WORD[session.role as keyof typeof ROLE_WORD] ?? 'Visitor';
  const eyebrow = checkedIn && r?.organisation ? `${r.organisation} · ${roleWord}` : (moment?.eyebrow ?? null);
  const subtitle =
    checkedIn && r?.checkedInAt
      ? `Checked in ${longDateTime(r.checkedInAt)}`
      : 'Everything you need for the event, in one place.';
  const refresh = () => {
    reg.refresh();
    info.refresh();
  };
  return (
    <RoleHome
      variant="tall"
      seed={`${session.role}-home`}
      eyebrow={eyebrow}
      title={(greeting) => (first ? `${greeting}, ${first}` : greeting)}
      subtitle={subtitle}
      headerRight={<NotificationBell />}
      onRefresh={refresh}
      testID="visitor-home"
    >
      <RoleGuide role="visitor" />
      <RegistrationStatusCard />
      {checkedIn ? (
        <>
          <NextSessionCard onPress={() => router.push('/(visitor)/schedule' as Href)} />
          <LatestAnnouncements />
          <AppText variant="caption" tone="muted" style={{ marginTop: spacing.xs }}>
            Need anything during the event?{' '}
            <AppText
              variant="caption"
              accessibilityRole="link"
              onPress={() => router.push('/(visitor)/help' as Href)}
              style={{ color: colors.primary, textDecorationLine: 'underline', fontFamily: 'Inter_600SemiBold' }}
            >
              Ask in Help.
            </AppText>
          </AppText>
        </>
      ) : (
        <>
          {r?.status === 'approved' ? <VolunteerCard /> : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <LinkTile
              title="Venues, helpdesk & FAQs"
              subtitle={info.data?.edition ?? info.data?.name ?? null}
              serif
              onPress={() => router.push('/(visitor)/info' as Href)}
            />
            <AnnouncementsTile />
          </View>
        </>
      )}
    </RoleHome>
  );
}
