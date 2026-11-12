/**
 * The short "how it works" tips shown on each role's first screen (GuideCard).
 * Plain language, one action per step; edit here to change what people see.
 */
import type { Role } from '@isf/shared';
import { GuideCard } from '@/components/ui';

interface GuideContent {
  title: string;
  steps: readonly string[];
}

const ROLE_GUIDES: Record<Role, GuideContent> = {
  startup: {
    title: 'How the app works',
    steps: [
      'Complete your event registration here on Home.',
      'Event staff review it. The bell at the top tells you when it is approved.',
      'Show the QR code from the Pass tab at the registration desk.',
      'Questions? Ask the AI help desk or a volunteer in the Help tab.',
    ],
  },
  speaker: {
    title: 'How the app works',
    steps: [
      'The Schedule tab shows the published programme, including your sessions.',
      'Questions about the event? Ask the AI help desk in the Help tab.',
      'Need someone on site? Ask for help in the Help tab.',
    ],
  },
  visitor: {
    title: 'How the app works',
    steps: [
      'Complete your event registration here on Home.',
      'Event staff review it. The bell at the top tells you when it is approved.',
      'Show the QR code from the Pass tab at the registration desk.',
      'Need anything during the event? Ask in the Help tab.',
    ],
  },
  volunteer: {
    title: 'How your tasks work',
    steps: [
      'Open a task to see what to do, where and by when.',
      'Tap Start task when you begin.',
      'Stuck? Tap Report blocker and say why. Your coordinator is told.',
      'Finished? Tap Submit for review (or Mark complete). You can attach a photo.',
    ],
  },
  lead: {
    title: 'Running your team',
    steps: [
      'Create tasks in the Tasks tab and choose the volunteers.',
      'Plan shifts in the Shifts tab.',
      'Check finished work under Tasks → In review.',
      'Need more people or reporting an incident? Use Report or request below.',
    ],
  },
  faculty: {
    title: 'Supervising your teams',
    steps: [
      'Tap a team to see all of its tasks.',
      'Approve finished work or ask for changes in the Reviews tab.',
      'Visitor requests that volunteers escalate appear in Escalations.',
    ],
  },
  desk: {
    title: 'Checking visitors in',
    steps: [
      "Scan the QR code on the visitor's pass.",
      'The result shows whether they are approved or already checked in.',
      'Assign a volunteer to guide them if they need one.',
      'No pass? Use Search to find them by name or reference code.',
    ],
  },
  super_admin: {
    title: 'Running the event',
    steps: [
      'Invite staff and set their roles under People.',
      'Review and approve registrations under More → Registrations.',
      'Publish the schedule and announcements under Content.',
      'The Dashboard shows live numbers. Pull down to refresh.',
    ],
  },
  jury: {
    title: 'How judging works',
    steps: [
      'Open a round under Evaluate when the organisers open it for scoring.',
      'Tap a startup and give a mark for each criterion. The total updates as you go.',
      'Save a draft anytime. Submit when you are sure: submitted marks are final.',
      'Connected to a startup? Declare a conflict of interest instead of scoring it.',
    ],
  },
};

/** A role's "how it works" tips, until the person dismisses them on this device. */
export function RoleGuide({ role }: { role: Role }) {
  const guide = ROLE_GUIDES[role];
  return <GuideCard id={role} title={guide.title} steps={guide.steps} />;
}
