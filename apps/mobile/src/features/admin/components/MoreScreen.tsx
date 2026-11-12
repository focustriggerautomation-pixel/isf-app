import { useRouter, type Href } from 'expo-router';
import { ListRow, SectionHeader, Screen } from '@/components/ui';
import type { IconName } from '@/components/ui';
import { SWATCH_ORDER } from '@/theme';

interface Item {
  title: string;
  subtitle: string;
  icon: IconName;
  href: string;
}

const ITEMS: Item[] = [
  {
    title: 'Events',
    subtitle: 'Current event, next events, which one you edit',
    icon: 'calendar-number-outline',
    href: '/(admin)/events',
  },
  {
    title: 'Registrations',
    subtitle: 'Review, approve, import',
    icon: 'id-card-outline',
    href: '/(admin)/registrations',
  },
  {
    title: 'Jury evaluation',
    subtitle: 'Pitch rounds, scoring and leaderboard',
    icon: 'ribbon-outline',
    href: '/(admin)/jury',
  },
  {
    title: 'Teams',
    subtitle: 'Leads, coordinators and members',
    icon: 'people-circle-outline',
    href: '/(admin)/teams',
  },
  {
    title: 'Reports & exports',
    subtitle: 'Permission-controlled CSV exports',
    icon: 'document-text-outline',
    href: '/(admin)/reports',
  },
  {
    title: 'Help Desk health',
    subtitle: 'Scan, recent failures and pack state (HDP-21)',
    icon: 'pulse-outline',
    href: '/(admin)/helpdesk-health',
  },
  {
    title: 'Data requests',
    subtitle: 'Copies, corrections and deletions (HDP-18)',
    icon: 'lock-closed-outline',
    href: '/(admin)/data-requests',
  },
  { title: 'Audit history', subtitle: 'High-impact actions', icon: 'shield-checkmark-outline', href: '/(admin)/audit' },
  { title: 'My account', subtitle: 'Profile and sign out', icon: 'person-circle-outline', href: '/(admin)/profile' },
];

/** Super Admin overflow menu: management tools and account. */
export function MoreScreen() {
  const router = useRouter();
  return (
    <Screen title="More">
      <SectionHeader title="Management" />
      {ITEMS.map((item, i) => (
        <ListRow
          key={item.href}
          title={item.title}
          subtitle={item.subtitle}
          icon={item.icon}
          swatch={SWATCH_ORDER[i % SWATCH_ORDER.length]}
          onPress={() => router.push(item.href as Href)}
        />
      ))}
    </Screen>
  );
}
