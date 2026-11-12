import { RoleTabsLayout } from '@/navigation/TabsLayout';
import { useSession } from '@/features/auth';

/** Visitors, and the participant roles that share their screens (startup, jury, speaker; R-08). */
export default function TabsLayout() {
  const { role } = useSession();
  return <RoleTabsLayout role={role} groupRole="visitor" />;
}
