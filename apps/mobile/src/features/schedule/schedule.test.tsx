import { render, screen } from '@testing-library/react-native';
import type { Resource } from '@/lib/resource';
import { ScheduleScreen } from './components/ScheduleScreen';
import { groupSessionsByDay } from './hooks/useEventContent';
import type { SessionModel } from './models';

const session = (over: Partial<SessionModel>): SessionModel => ({
  id: 's',
  title: 'Session',
  description: '',
  startAt: '2026-12-18T04:00:00.000Z',
  endAt: '2026-12-18T05:00:00.000Z',
  timeConfirmed: false,
  venueId: null,
  venueName: null,
  track: null,
  isTentative: true,
  version: 1,
  updatedAt: null,
  kind: null,
  audienceCategories: [],
  speakers: [],
  ...over,
});

let mockSessions: Resource<SessionModel[]>;
jest.mock('./hooks/useEventContent', () => {
  const actual = jest.requireActual('./hooks/useEventContent');
  // Startup Jathara's days, as the event information row gives them (R-07).
  const days = actual.daysOf({
    id: 'startup-jathara-2026',
    startDate: '2026-12-18',
    endDate: '2026-12-20',
    welcomeDinnerDate: '2026-12-17',
    preEventLabel: 'Welcome dinner',
  });
  return { ...actual, useSessions: () => mockSessions, useEventDays: () => days };
});

describe('schedule', () => {
  it('builds the day tabs from the event dates, not from code', () => {
    const { daysOf } = jest.requireActual('./hooks/useEventContent');
    expect(
      daysOf({ startDate: '2027-03-10', endDate: '2027-03-11', welcomeDinnerDate: '2027-03-09', preEventLabel: null }),
    ).toEqual([
      { key: '2027-03-09', label: '9 Mar', caption: 'Before the event' },
      { key: '2027-03-10', label: '10 Mar', caption: 'Day 1' },
      { key: '2027-03-11', label: '11 Mar', caption: 'Day 2' },
    ]);
    expect(daysOf(undefined)).toEqual([]);
  });

  it('groups sessions by IST day, not UTC day', () => {
    const late = session({ id: 'late', startAt: '2026-12-17T19:00:00.000Z' }); // 00:30 IST on 18 Dec
    const groups = groupSessionsByDay([late, session({ id: 'a' })]);
    expect(Object.keys(groups)).toEqual(['2026-12-18']);
    expect(groups['2026-12-18']?.map((s) => s.id)).toEqual(['late', 'a']);
  });

  it('labels tentative sessions and unconfirmed times and venues', async () => {
    mockSessions = {
      status: 'ready',
      data: [session({ id: 'opening', title: 'Opening ceremony' })],
      error: null,
      isStale: false,
      lastUpdated: Date.now(),
      refresh: jest.fn(),
    };
    await render(<ScheduleScreen />);
    expect(screen.getByText('Opening ceremony')).toBeTruthy();
    expect(screen.getByText('Tentative')).toBeTruthy();
    expect(screen.getByText('Time TBA')).toBeTruthy();
    expect(screen.getByText('Venue TBA')).toBeTruthy();
    // A day with tentative sessions says so in its header (canvas: "Draft programme").
    expect(screen.getByText('Draft programme · times to be confirmed')).toBeTruthy();
  });

  it('shows confirmed times in IST', async () => {
    mockSessions = {
      status: 'ready',
      data: [session({ id: 'x', title: 'Panel', timeConfirmed: true, venueName: 'Main hall' })],
      error: null,
      isStale: false,
      lastUpdated: Date.now(),
      refresh: jest.fn(),
    };
    await render(<ScheduleScreen />);
    // Start and end in IST, in the time column.
    expect(screen.getByText('09:30')).toBeTruthy();
    expect(screen.getByText('10:30')).toBeTruthy();
    expect(screen.getByText('Main hall')).toBeTruthy();
  });
});
