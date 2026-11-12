import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { TakeoverDetail, TakeoverSummary } from '@isf/shared';
import { TakeoverChatScreen, TakeoverQueueScreen } from './components/TakeoverScreens';
import { takeoverRepository } from './takeoverRepository';

const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack, canGoBack: () => true }),
  useLocalSearchParams: () => ({ id: '00000000-0000-4000-8000-000000000001' }),
  useFocusEffect: (effect: () => () => void) =>
    jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]),
}));
jest.mock('@/features/auth', () => ({
  useSession: () => ({
    uid: 'me',
    role: 'desk',
    caps: [],
    scope: { memberTeamIds: [], leadTeamIds: [], facultyTeamIds: [] },
  }),
}));
jest.mock('@/lib/ids', () => ({ newOperationId: () => `op${Math.random().toString(36).slice(2, 12)}` }));
jest.mock('@/lib/supabase', () => ({ callFunction: jest.fn() }));

const ID = '00000000-0000-4000-8000-000000000001';
const summary = (over: Partial<TakeoverSummary> = {}): TakeoverSummary => ({
  id: ID,
  status: 'requested',
  assignedTo: null,
  assignedName: null,
  requestedAt: '2026-12-18T05:00:00Z',
  claimedAt: null,
  lastUserAt: '2026-12-18T05:01:00Z',
  closedAt: null,
  messageCount: 1,
  replyWindowOpen: true,
  ...over,
});
const detail = (over: Partial<TakeoverDetail> = {}): TakeoverDetail => ({
  ...summary({ status: 'active', assignedTo: 'me', assignedName: 'Me' }),
  messages: [{ id: '1', direction: 'in', text: 'My bag is lost', staffName: null, at: '2026-12-18T05:01:00Z' }],
  ...over,
});

beforeEach(() => {
  jest.restoreAllMocks();
  mockPush.mockReset();
  mockBack.mockReset();
});

describe('WhatsApp takeover queue', () => {
  it('lists waiting conversations without any message text and opens one', async () => {
    jest.spyOn(takeoverRepository, 'list').mockResolvedValue({ takeovers: [summary()] });
    const get = jest.spyOn(takeoverRepository, 'get');
    await render(<TakeoverQueueScreen />);
    expect(await screen.findByText('Waiting')).toBeTruthy();
    expect(screen.queryByText(/bag/)).toBeNull();
    expect(get).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText(/Conversation from/));
    expect(mockPush).toHaveBeenCalledWith(`/(desk)/whatsapp-chat?id=${ID}`);
  });
});

describe('WhatsApp takeover conversation', () => {
  it('does not load content before the conversation is taken; taking it shows the messages', async () => {
    let taken = false;
    jest.spyOn(takeoverRepository, 'list').mockImplementation(async () => ({
      takeovers: [taken ? summary({ status: 'active', assignedTo: 'me' }) : summary()],
    }));
    const get = jest.spyOn(takeoverRepository, 'get').mockResolvedValue(detail());
    jest.spyOn(takeoverRepository, 'claim').mockImplementation(async () => {
      taken = true;
      return { id: ID };
    });
    await render(<TakeoverChatScreen />);
    await fireEvent.press(await screen.findByText('Take this conversation'));
    expect(await screen.findByText('My bag is lost')).toBeTruthy();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('replies with an operation ID, and closes with a fixed reason', async () => {
    jest
      .spyOn(takeoverRepository, 'list')
      .mockResolvedValue({ takeovers: [summary({ status: 'active', assignedTo: 'me' })] });
    jest.spyOn(takeoverRepository, 'get').mockResolvedValue(detail());
    const reply = jest.spyOn(takeoverRepository, 'reply').mockResolvedValue({ id: ID });
    const close = jest.spyOn(takeoverRepository, 'close').mockResolvedValue({ id: ID, notified: true });
    await render(<TakeoverChatScreen />);
    await fireEvent.changeText(await screen.findByLabelText('Reply'), 'We have your bag at the desk.');
    await fireEvent.press(screen.getByText('Send reply'));
    await waitFor(() =>
      expect(reply).toHaveBeenCalledWith({
        id: ID,
        text: 'We have your bag at the desk.',
        operationId: expect.stringMatching(/^op/),
      }),
    );
    await fireEvent.press(screen.getByText('Close conversation'));
    await fireEvent.press(screen.getByText('Resolved'));
    await waitFor(() =>
      expect(close).toHaveBeenCalledWith({ id: ID, reason: 'resolved', operationId: expect.any(String) }),
    );
    expect(mockBack).toHaveBeenCalled();
  });

  it('shows the reply window as closed after 24 hours and offers no reply box', async () => {
    jest
      .spyOn(takeoverRepository, 'list')
      .mockResolvedValue({ takeovers: [summary({ status: 'active', assignedTo: 'me', replyWindowOpen: false })] });
    jest.spyOn(takeoverRepository, 'get').mockResolvedValue(detail({ replyWindowOpen: false }));
    await render(<TakeoverChatScreen />);
    expect(await screen.findByText('Reply window closed')).toBeTruthy();
    expect(screen.queryByLabelText('Reply')).toBeNull();
  });

  it('a conversation held by someone else shows who has it and no content', async () => {
    jest
      .spyOn(takeoverRepository, 'list')
      .mockResolvedValue({ takeovers: [summary({ status: 'active', assignedTo: 'other', assignedName: 'Asha' })] });
    const get = jest.spyOn(takeoverRepository, 'get');
    await render(<TakeoverChatScreen />);
    expect(await screen.findByText('Asha has this conversation.')).toBeTruthy();
    expect(get).not.toHaveBeenCalled();
    await act(async () => {});
  });
});

describe('audit-friendly refresh', () => {
  it('fetches the content again only when the message count changes', async () => {
    jest.useFakeTimers();
    try {
      let count = 1;
      jest.spyOn(takeoverRepository, 'list').mockImplementation(async () => ({
        takeovers: [summary({ status: 'active', assignedTo: 'me', messageCount: count })],
      }));
      const get = jest.spyOn(takeoverRepository, 'get').mockImplementation(async () => detail({ messageCount: count }));
      await render(<TakeoverChatScreen />);
      await act(async () => {});
      expect(get).toHaveBeenCalledTimes(1);
      await act(async () => {
        jest.advanceTimersByTime(15_000);
      });
      expect(get).toHaveBeenCalledTimes(1);
      count = 2;
      await act(async () => {
        jest.advanceTimersByTime(15_000);
      });
      await act(async () => {});
      expect(get).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
