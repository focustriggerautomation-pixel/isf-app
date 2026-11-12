import { useSession } from '@/features/auth';
import { ScheduleScreen } from '@/features/schedule';

/** Speakers share the visitor screens; Schedule is their home, so it shows on the woven sky. */
export default function Schedule() {
  const { role, displayName } = useSession();
  return <ScheduleScreen speaker={role === 'speaker' ? { firstName: displayName.split(' ')[0] ?? '' } : null} />;
}
