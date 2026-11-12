/**
 * Role → route group mapping and each role's bottom tabs. The visible tabs are
 * presentation only; every read and write is still authorised by row-level
 * security and the `api` Edge Function (§4).
 */
import type { Role } from '@isf/shared';
import type { IconName } from '@/components/ui';

type RouteGroup = '(visitor)' | '(volunteer)' | '(faculty)' | '(desk)' | '(lead)' | '(admin)' | '(jury)';

export const ROLE_GROUP: Record<Role, RouteGroup> = {
  visitor: '(visitor)',
  volunteer: '(volunteer)',
  faculty: '(faculty)',
  desk: '(desk)',
  lead: '(lead)',
  super_admin: '(admin)',
  jury: '(jury)',
  // Startups and speakers (R-08) share the visitor screens; their tabs differ (ROLE_TABS).
  startup: '(visitor)',
  speaker: '(visitor)',
};

interface TabDefinition {
  /** Route file name inside the group. */
  name: string;
  title: string;
  icon: IconName;
  iconActive: IconName;
}

const tab = (name: string, title: string, icon: string): TabDefinition => ({
  name,
  title,
  icon: `${icon}-outline` as IconName,
  iconActive: icon as IconName,
});

export const ROLE_TABS: Record<Role, readonly TabDefinition[]> = {
  visitor: [
    tab('home', 'Home', 'home'),
    tab('schedule', 'Schedule', 'calendar'),
    // The pass gets the centre seat (canvas "Tab bar"): it is what people reach for under pressure.
    tab('pass', 'Pass', 'qr-code'),
    tab('help', 'Help', 'chatbubble-ellipses'),
    tab('profile', 'Profile', 'person-circle'),
  ],
  volunteer: [
    tab('tasks', 'Tasks', 'checkbox'),
    tab('shifts', 'Shifts', 'time'),
    tab('visitors', 'Visitors', 'people'),
    tab('profile', 'Profile', 'person-circle'),
  ],
  faculty: [
    tab('teams', 'Teams', 'people-circle'),
    tab('reviews', 'Reviews', 'clipboard'),
    tab('escalations', 'Escalations', 'warning'),
    tab('profile', 'Profile', 'person-circle'),
  ],
  desk: [
    tab('scan', 'Scan', 'scan'),
    tab('search', 'Search', 'search'),
    tab('assist', 'Helpdesk', 'help-buoy'),
    tab('profile', 'Profile', 'person-circle'),
  ],
  lead: [
    tab('team', 'Team', 'people'),
    tab('tasks', 'Tasks', 'checkbox'),
    tab('shifts', 'Shifts', 'time'),
    tab('profile', 'Profile', 'person-circle'),
  ],
  super_admin: [
    tab('dashboard', 'Dashboard', 'speedometer'),
    tab('users', 'People', 'people'),
    tab('tasks', 'Tasks', 'checkbox'),
    tab('content', 'Content', 'megaphone'),
    tab('more', 'More', 'ellipsis-horizontal-circle'),
  ],
  jury: [
    tab('evaluate', 'Evaluate', 'ribbon'),
    tab('schedule', 'Schedule', 'calendar'),
    tab('profile', 'Profile', 'person-circle'),
  ],
  // Startups and exhibitors register and get a pass like visitors.
  startup: [
    tab('home', 'Home', 'home'),
    tab('schedule', 'Schedule', 'calendar'),
    // The pass gets the centre seat (canvas "Tab bar"): it is what people reach for under pressure.
    tab('pass', 'Pass', 'qr-code'),
    tab('help', 'Help', 'chatbubble-ellipses'),
    tab('profile', 'Profile', 'person-circle'),
  ],
  // Minimal until their features are specified (owner, 7 Nov 2026): schedule, help (Ask) and profile.
  speaker: [
    tab('schedule', 'Schedule', 'calendar'),
    tab('help', 'Help', 'help-buoy'),
    tab('profile', 'Profile', 'person-circle'),
  ],
};

/** First screen after sign-in for each role. */
export function roleHome(role: Role): string {
  const first = ROLE_TABS[role][0];
  return `/${ROLE_GROUP[role]}/${first?.name ?? ''}`;
}
