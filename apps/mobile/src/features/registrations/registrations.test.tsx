import { fireEvent, render, screen } from '@testing-library/react-native';
import type { Resource } from '@/lib/resource';
import { PassScreen } from './components/PassScreen';
import type { RegistrationModel } from './models';

const refresh = jest.fn();

function resource<T>(data: T, over: Partial<Resource<T>> = {}): Resource<T> {
  return { status: 'ready', data, error: null, isStale: false, lastUpdated: null, refresh, ...over };
}

let mockReg: Resource<RegistrationModel | null>;
let mockToken: Resource<string | null>;

const mockCheck = jest.fn();
jest.mock('./hooks/useRegistrations', () => ({
  useMyRegistration: () => mockReg,
  usePassToken: () => mockToken,
  useClaimByEmail: () => ({ state: { kind: 'none' }, check: mockCheck }),
}));
jest.mock('@/features/auth', () => ({ useSession: () => ({ email: 'meera@example.org' }) }));

const approvedReg: RegistrationModel = {
  id: 'reg-1',
  referenceCode: 'JTH-4K7Q2',
  fullName: 'Meera Kapoor',
  organisation: null,
  category: 'investor',
  status: 'approved',
  statusReason: null,
  statusUpdatedAt: null,
  checkInStatus: 'not_checked_in',
  checkedInAt: null,
  activeAssignmentId: null,
  activeVolunteerId: null,
  sourceSystem: 'mobile',
  syncStatus: 'synced',
  ownerUid: 'user-1',
  version: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('PassScreen (investor pass)', () => {
  it('shows the woven frame only once the approved pass QR itself is actually rendered', async () => {
    mockReg = resource(approvedReg);
    mockToken = resource('opaque-token-value');
    await render(<PassScreen />);
    expect(screen.getByTestId('pass-woven-frame', { includeHiddenElements: true })).toBeTruthy();
  });

  it('shows no woven frame when there is no registration yet', async () => {
    mockReg = resource(null);
    mockToken = resource(null);
    await render(<PassScreen />);
    expect(screen.queryByTestId('pass-woven-frame', { includeHiddenElements: true })).toBeNull();
    expect(await screen.findByText('No registration yet')).toBeTruthy();
    // Registrations come from the Google Form: the pass explains where it comes from, with no form to fill in.
    expect(screen.getByText(/Google Form.*meera@example\.org/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Check again'));
    expect(mockCheck).toHaveBeenCalled();
  });

  it('shows no woven frame when the registration is not approved yet', async () => {
    mockReg = resource({ ...approvedReg, status: 'submitted' });
    mockToken = resource(null);
    await render(<PassScreen />);
    expect(screen.queryByTestId('pass-woven-frame', { includeHiddenElements: true })).toBeNull();
    expect(await screen.findByText('Pass not available yet')).toBeTruthy();
  });

  it('shows no woven frame while the pass token is still loading', async () => {
    mockReg = resource(approvedReg);
    mockToken = { status: 'loading', data: undefined, error: null, isStale: false, lastUpdated: null, refresh };
    await render(<PassScreen />);
    expect(screen.queryByTestId('pass-woven-frame', { includeHiddenElements: true })).toBeNull();
    expect(await screen.findByText('Loading your pass…')).toBeTruthy();
  });

  it('shows no woven frame when the pass token is unavailable (never loaded offline)', async () => {
    mockReg = resource(approvedReg);
    mockToken = resource(null);
    await render(<PassScreen />);
    expect(screen.queryByTestId('pass-woven-frame', { includeHiddenElements: true })).toBeNull();
    expect(await screen.findByText('Pass unavailable')).toBeTruthy();
  });

  it('shows no woven frame while the registration resource itself is still loading', async () => {
    mockReg = { status: 'loading', data: undefined, error: null, isStale: false, lastUpdated: null, refresh };
    mockToken = resource(null);
    await render(<PassScreen />);
    expect(screen.queryByTestId('pass-woven-frame', { includeHiddenElements: true })).toBeNull();
  });
});
