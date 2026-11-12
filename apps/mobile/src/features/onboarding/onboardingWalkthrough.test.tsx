import { fireEvent, render, screen } from '@testing-library/react-native';
import { OnboardingWalkthrough } from './OnboardingWalkthrough';
import * as storage from './storage';

// `router.replace` is what the screen itself calls; `useRouter` is also mocked because
// `Screen.tsx` (consumed here, per the brief) calls it unconditionally for its back button.
jest.mock('expo-router', () => ({
  router: { replace: jest.fn() },
  useRouter: () => ({ back: jest.fn(), canGoBack: () => false, replace: jest.fn() }),
}));
// Onboarding only ever renders for a signed-in user; `useSession()` needs a session in context,
// so it's mocked the same way other screen tests mock the current session (see events.test.tsx).
jest.mock('@/features/auth', () => ({
  useSession: () => ({ uid: 'visitor-1', role: 'visitor', caps: [], scope: {} }),
}));

describe('OnboardingWalkthrough', () => {
  it('welcomes, steps through all 4 content steps, and ends with Get started', async () => {
    const marked = jest.spyOn(storage, 'markOnboardingSeen').mockResolvedValue();
    await render(<OnboardingWalkthrough />);
    expect(await screen.findByText("Hi, I'm Jatha.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Let's go"));
    expect(await screen.findByText('Your Home')).toBeTruthy();
    for (let i = 0; i < 3; i++) await fireEvent.press(screen.getByText('Next'));
    expect(await screen.findByText('Ask the help desk')).toBeTruthy();
    await fireEvent.press(screen.getByText('Next'));
    expect(await screen.findByText("That's the tour.")).toBeTruthy();
    await fireEvent.press(screen.getByText('Get started'));
    expect(marked).toHaveBeenCalled();
  });

  it('marks onboarding seen on Skip from any step, not just on completion', async () => {
    const marked = jest.spyOn(storage, 'markOnboardingSeen').mockResolvedValue();
    await render(<OnboardingWalkthrough />);
    await fireEvent.press(screen.getByText('Skip'));
    expect(marked).toHaveBeenCalled();
    expect(await screen.findByText("That's the tour.")).toBeTruthy();
  });
});
