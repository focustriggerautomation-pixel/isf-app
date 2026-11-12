import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ProfileScreen } from './ProfileScreen';
import * as onboardingStorage from '@/features/onboarding/storage';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, navigate: jest.fn(), back: jest.fn(), canGoBack: () => true }),
}));
// EditProfileCard (rendered by ProfileScreen) needs an operation id; expo-crypto's native
// randomUUID isn't available under plain RTL render (see helpdesk.test.tsx for the same mock).
jest.mock('@/lib/ids', () => ({ newOperationId: () => 'op-test' }));

const session = {
  uid: 'visitor-1',
  email: 'visitor@demo.isf.local',
  emailVerified: true,
  displayName: 'Visitor One',
  role: 'visitor' as const,
  caps: [],
  phone: null,
  scope: {},
  preferences: { shareContactWithVisitors: false },
};

// ProfileScreen and the components it renders (EditProfileCard, EventLinks) read the
// session via `useSession`, imported from two different module paths that both resolve
// to this same file, so mocking it here covers every consumer.
jest.mock('@/features/auth/hooks/useAuth', () => ({
  useAuth: () => ({ signOut: jest.fn() }),
  useSession: () => session,
}));
jest.mock('@/lib/offline', () => ({
  useWriteQueue: () => ({
    items: [],
    submit: jest.fn(),
    flush: jest.fn(),
    retry: jest.fn(),
    discard: jest.fn(),
    clear: jest.fn(),
  }),
}));

describe('ProfileScreen', () => {
  it('replays the welcome tour: navigates to /onboarding without clearing the onboarding flag first', async () => {
    // The walkthrough marks itself seen again on completion (markOnboardingSeen); resetting the
    // flag here first would leave it cleared if the user backs out mid-replay, so this row must
    // never call resetOnboarding.
    const reset = jest.spyOn(onboardingStorage, 'resetOnboarding').mockResolvedValue();
    await render(<ProfileScreen />);
    await fireEvent.press(await screen.findByText('Replay the welcome tour'));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/onboarding'));
    expect(reset).not.toHaveBeenCalled();
  });
});
