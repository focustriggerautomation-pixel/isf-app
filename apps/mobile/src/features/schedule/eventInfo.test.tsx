import { render, screen } from '@testing-library/react-native';
import type { Resource } from '@/lib/resource';
import { EventInfoScreen } from './components/EventInfoScreen';
import type { EventInfoModel } from './models';

const mockBase = { error: null, isStale: false, lastUpdated: null, refresh: jest.fn(), status: 'ready' as const };
let mockInfo: Resource<EventInfoModel>;
jest.mock('./hooks/useEventContent', () => ({
  useEventInfo: () => mockInfo,
  useFaqs: () => ({ ...mockBase, data: [] }),
  useVenues: () => ({ ...mockBase, data: [] }),
}));

const info = (over: Partial<EventInfoModel>): EventInfoModel => ({
  id: 'startup-jathara-2026',
  name: 'ISF Startup Jathara 2026',
  organiser: 'International Startup Foundation (ISF)',
  host: 'GIET University, Gunupur, Odisha',
  startDate: '2026-12-17',
  endDate: '2026-12-20',
  welcomeDinnerDate: '2026-12-17',
  preEventLabel: null,
  edition: null,
  tagline: null,
  summary: '',
  travelInfo: null,
  accommodationInfo: null,
  helpdeskContacts: [],
  safetyRoute: null,
  emergencyGuidance: null,
  ...over,
});

describe('Event information dates', () => {
  it('shows only the main event when the programme starts on its first day (final agenda: 17 Dec is Day 1)', async () => {
    mockInfo = { ...mockBase, data: info({}) };
    await render(<EventInfoScreen />);
    expect(screen.getByText('Main event')).toBeTruthy();
    expect(screen.queryByText('Welcome dinner')).toBeNull();
  });

  it('shows a day before the main event under its own label', async () => {
    mockInfo = { ...mockBase, data: info({ startDate: '2026-12-18', preEventLabel: 'Pre-summit breakouts' }) };
    await render(<EventInfoScreen />);
    expect(screen.getByText('Pre-summit breakouts')).toBeTruthy();
  });
});
