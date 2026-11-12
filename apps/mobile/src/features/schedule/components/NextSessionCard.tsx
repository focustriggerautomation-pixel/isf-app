import { formatTime, useNow } from '@/lib/time';
import { TimeCard } from '@/components/home';
import { nextSession, type UpcomingSession } from '../eventMoment';
import { useSessions } from '../hooks/useEventContent';

const CAPTION: Record<UpcomingSession['when'], string> = {
  now: 'On now',
  tonight: 'Tonight',
  today: 'Today',
  later: 'Next',
};

/**
 * The session on now or next (canvas "19:30 TONIGHT · Cultural dinner under the stars"), from the
 * published schedule. Nothing is shown when no session is coming up.
 */
export function NextSessionCard({ onPress }: { onPress?: () => void }) {
  const sessions = useSessions();
  const now = useNow();
  const next = sessions.data ? nextSession(sessions.data, now) : null;
  if (!next) return null;
  const s = next.session;
  const time = s.timeConfirmed ? formatTime(s.startAt) : 'TBA';
  const where = [s.venueName, s.isTentative ? 'Tentative' : null].filter(Boolean).join(' · ');
  return (
    <TimeCard
      time={time}
      caption={CAPTION[next.when]}
      title={s.title}
      body={where || null}
      onPress={onPress}
      accessibilityLabel={`${CAPTION[next.when]} at ${time}: ${s.title}. ${where}`}
    />
  );
}
