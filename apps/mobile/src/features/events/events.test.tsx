import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { EventModel } from '@isf/shared';
import { EventFormScreen, EventsScreen } from './components/EventsScreens';
import { eventsRepository } from './repository';

const mockBack = jest.fn();
let mockParams: { id?: string } = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: mockBack, canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@/features/auth', () => ({
  useSession: () => ({ uid: 'admin', role: 'super_admin', caps: [], scope: {} }),
}));
jest.mock('@/lib/supabase', () => ({ callFunction: jest.fn() }));

const event = (over: Partial<EventModel>): EventModel => ({
  id: 'startup-jathara-2026',
  name: 'ISF Startup Jathara 2026',
  organiser: 'ISF',
  host: 'GIET University',
  timezone: 'Asia/Kolkata',
  scheduleFrom: '2026-12-17',
  startDate: '2026-12-18',
  endDate: '2026-12-20',
  preEventLabel: 'Welcome dinner',
  edition: null,
  tagline: null,
  websiteUrl: null,
  registrationUrl: null,
  status: 'published',
  isCurrent: true,
  ...over,
});
const NEXT = event({ id: 'isf-summit-2027', name: 'ISF Summit 2027', isCurrent: false, status: 'published' });

beforeEach(() => {
  jest.restoreAllMocks();
  mockBack.mockReset();
  mockParams = {};
  jest.spyOn(eventsRepository, 'subscribeEvents').mockImplementation((onNext) => {
    onNext({ data: [event({}), NEXT], fromCache: false });
    return () => {};
  });
  jest.spyOn(eventsRepository, 'workingEventId').mockResolvedValue(null);
});

describe('Events screen (R-07)', () => {
  it('shows which event is current and which one is being edited', async () => {
    await render(<EventsScreen />);
    expect(await screen.findByText('Current')).toBeTruthy();
    expect(screen.getByText('You are editing this event')).toBeTruthy();
  });

  it('switches the working event and makes a published event current with a reason', async () => {
    const setWorking = jest.spyOn(eventsRepository, 'setWorking').mockResolvedValue({ id: NEXT.id });
    const setCurrent = jest.spyOn(eventsRepository, 'setCurrent').mockResolvedValue({ id: NEXT.id });
    await render(<EventsScreen />);
    await fireEvent.press(await screen.findByText('Work on this event'));
    await waitFor(() => expect(setWorking).toHaveBeenCalledWith({ id: NEXT.id }));
    await fireEvent.press(screen.getByText('Make current'));
    await fireEvent.changeText(screen.getByLabelText(/reason/i), 'Next edition starts');
    await fireEvent.press(screen.getAllByText('Make current').at(-1)!);
    await waitFor(() => expect(setCurrent).toHaveBeenCalledWith({ id: NEXT.id, reason: 'Next edition starts' }));
  });
});

describe('Event form', () => {
  it('creates a new event, copying the current event content as drafts by default', async () => {
    const create = jest.spyOn(eventsRepository, 'create').mockResolvedValue({ id: 'isf-2028' });
    await render(<EventFormScreen />);
    await fireEvent.changeText(screen.getByLabelText('Event id'), 'isf-2028');
    await fireEvent.changeText(screen.getByLabelText('Name'), 'ISF 2028');
    await fireEvent.changeText(screen.getByLabelText('Host and place'), 'Test Campus');
    await fireEvent.changeText(screen.getByLabelText('First day (YYYY-MM-DD)'), '2028-01-10');
    await fireEvent.changeText(screen.getByLabelText('Last day (YYYY-MM-DD)'), '2028-01-11');
    await fireEvent.press(screen.getByText('Create event'));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'isf-2028',
          scheduleFrom: '2028-01-10',
          startDate: '2028-01-10',
          endDate: '2028-01-11',
          cloneFrom: 'startup-jathara-2026',
        }),
      ),
    );
    expect(mockBack).toHaveBeenCalled();
  });

  it('refuses dates out of order before calling the server', async () => {
    const create = jest.spyOn(eventsRepository, 'create');
    await render(<EventFormScreen />);
    await fireEvent.changeText(screen.getByLabelText('Event id'), 'isf-2028');
    await fireEvent.changeText(screen.getByLabelText('Name'), 'ISF 2028');
    await fireEvent.changeText(screen.getByLabelText('Host and place'), 'Test Campus');
    await fireEvent.changeText(screen.getByLabelText('First day (YYYY-MM-DD)'), '2028-01-12');
    await fireEvent.changeText(screen.getByLabelText('Last day (YYYY-MM-DD)'), '2028-01-11');
    await fireEvent.press(screen.getByText('Create event'));
    expect(await screen.findByText(/Dates must be in order/)).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });
});
