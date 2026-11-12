import { Redirect, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { useAuth } from '@/features/auth';
import { roleHome } from '@/navigation/roles';
import { hasSeenOnboarding } from '@/features/onboarding/storage';

/**
 * Entry point: a signed-out user goes straight to login (no storage check needed).
 * A signed-in user goes to the first-login walkthrough until they've seen it once
 * on this device, then straight to their role's dashboard.
 */
export default function Index() {
  const { session } = useAuth();
  const [dest, setDest] = useState<Href | null>(null);

  useEffect(() => {
    if (!session) return;
    let active = true;
    hasSeenOnboarding().then((seen) => {
      if (active) setDest((seen ? roleHome(session.role) : '/onboarding') as Href);
    });
    return () => {
      active = false;
    };
  }, [session]);

  if (!session) return <Redirect href={'/login' as Href} />;
  if (!dest) return null;
  return <Redirect href={dest} />;
}
