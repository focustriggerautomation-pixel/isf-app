import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { DataRequestModel } from '@isf/shared';
import { DataRequestsScreen, PrivacyScreen, PublicPrivacyScreen } from './components/PrivacyScreens';
import { privacyRepository } from './repository';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), canGoBack: () => true }) }));
jest.mock('@/features/auth', () => ({ useSession: () => ({ uid: 'me', role: 'visitor' }) }));
jest.mock('@/lib/ids', () => ({ newOperationId: () => 'op12345678' }));
jest.mock('@/lib/supabase', () => ({ callFunction: jest.fn() }));

const request = (over: Partial<DataRequestModel> = {}): DataRequestModel => ({
  id: 'r1',
  userId: 'me',
  kind: 'export',
  status: 'open',
  createdAt: '2026-11-07T10:00:00Z',
  handledAt: null,
  ...over,
});
const feed =
  <T,>(value: T) =>
  (onNext: (r: { data: T; fromCache: boolean }) => void) => {
    onNext({ data: value, fromCache: false });
    return () => {};
  };

beforeEach(() => jest.restoreAllMocks());

describe('Privacy screen (R-10)', () => {
  it('turns WhatsApp updates on as a recorded consent, separate from verification', async () => {
    jest.spyOn(privacyRepository, 'subscribeWhatsAppConsent').mockReturnValue(feed(false));
    jest.spyOn(privacyRepository, 'subscribeRequests').mockReturnValue(feed<DataRequestModel[]>([]));
    const setConsent = jest.spyOn(privacyRepository, 'setConsent').mockResolvedValue({});
    await render(<PrivacyScreen />);
    await fireEvent.press(await screen.findByText('Receive WhatsApp updates'));
    await waitFor(() => expect(setConsent).toHaveBeenCalledWith({ purpose: 'whatsapp_updates', granted: true }));
  });

  it('files a data request with an operation ID and lists only the user own requests', async () => {
    jest.spyOn(privacyRepository, 'subscribeWhatsAppConsent').mockReturnValue(feed(true));
    const subscribe = jest.spyOn(privacyRepository, 'subscribeRequests').mockReturnValue(feed([request()]));
    const ask = jest.spyOn(privacyRepository, 'request').mockResolvedValue({ id: 'r2', existing: false });
    await render(<PrivacyScreen />);
    expect(subscribe).toHaveBeenCalledWith('me');
    expect(await screen.findByText('Received')).toBeTruthy();
    await fireEvent.press(screen.getByText('Request: Delete my data'));
    await waitFor(() => expect(ask).toHaveBeenCalledWith({ kind: 'delete', operationId: 'op12345678' }));
  });
});

describe('Data requests screen (Super Admin)', () => {
  it('updates a request with a reason', async () => {
    jest.spyOn(privacyRepository, 'subscribeRequests').mockReturnValue(feed([request()]));
    const update = jest.spyOn(privacyRepository, 'update').mockResolvedValue({});
    await render(<DataRequestsScreen />);
    await fireEvent.press(await screen.findByText('Mark done'));
    await fireEvent.changeText(screen.getByLabelText(/reason/i), 'Copy sent by e-mail');
    await fireEvent.press(screen.getByText('Update'));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith({ id: 'r1', status: 'done', reason: 'Copy sent by e-mail' }),
    );
  });
});

describe('Public Privacy screen (unauthenticated)', () => {
  it('renders privacy disclosures without requiring a user session', async () => {
    await render(<PublicPrivacyScreen />);
    expect(await screen.findByText('Overview & Scope')).toBeTruthy();
    expect(await screen.findByText('Read complete online policy')).toBeTruthy();
  });
});
