import type { JathaState } from '@/components/mascot';

export interface OnboardingStep {
  key: 'home' | 'schedule' | 'pass' | 'helpdesk';
  mascotState: JathaState;
  title: string;
  body: string;
}

export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  {
    key: 'home',
    mascotState: 'answering',
    title: 'Your Home',
    body: "Your Home always shows what's happening right now, and what's next for you.",
  },
  {
    key: 'schedule',
    mascotState: 'thinking',
    title: 'Schedule',
    body: 'Browse every day’s sessions here — I’ll flag the ones worth your time as “On now”.',
  },
  {
    key: 'pass',
    mascotState: 'success',
    title: 'Your Pass',
    body: 'Your Pass works offline — show this QR at any desk, even without signal.',
  },
  {
    key: 'helpdesk',
    mascotState: 'listening',
    title: 'Ask the help desk',
    body: 'Stuck on something? Ask me anytime — directions, shuttle times, food, anything else.',
  },
];
