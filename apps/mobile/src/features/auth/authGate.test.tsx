import { join } from 'path';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authRepository } from './repository';
import { MOCK_PASSWORD } from './mockRepository';
import { markOnboardingSeen } from '@/features/onboarding/storage';

const APP_DIR = join(__dirname, '../../../app');

async function signInThroughUi(email: string, password: string) {
  await waitFor(() => screen.getByTestId('login-email'));
  await fireEvent.changeText(screen.getByTestId('login-email'), email);
  await fireEvent.changeText(screen.getByTestId('login-password'), password);
  await fireEvent.press(screen.getByTestId('login-submit'));
}

describe('auth gate', () => {
  afterEach(async () => {
    await act(() => authRepository.signOut());
    // These tests are about role-routing, not onboarding; the gate's own behavior
    // is covered separately below, with the onboarding-seen flag explicitly controlled.
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith('isf:onboarding:')));
  });

  it('sends signed-out users to the login screen', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId('login-screen')).toBeTruthy());
    expect(screen).toHavePathname('/login');
  });

  it('renders a woven band along the foot of the sign-in hero', async () => {
    // The hero's own background/border stay theme-adaptive (Card.tsx's HeroBackdrop
    // always paints an opaque gradient from the *current* theme's hero tokens over
    // whatever background the Card is given, so a fixed-dark override is painted over
    // and never actually renders — not testable this way). What's actually true and
    // actually renders is the woven band on top of that backdrop.
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId('login-screen')).toBeTruthy());
    // Decorative band: hidden from screen readers, so it must be looked up with includeHiddenElements.
    expect(screen.getByTestId('login-hero-weave', { includeHiddenElements: true })).toBeTruthy();
  });

  it('lists no accounts on the sign-in page', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId('login-screen')).toBeTruthy());
    expect(screen.queryByText(/demo\.isf\.local/)).toBeNull();
    expect(screen.queryByText(/@gmail\.com/)).toBeNull();
    expect(screen.queryByText(/test accounts/i)).toBeNull();
    expect(screen.getByTestId('login-email').props.value).toBe('');
    expect(screen.getByTestId('login-password').props.value).toBe('');
  });

  it('routes a volunteer to the volunteer dashboard after sign-in', async () => {
    // Role-routing only, not onboarding: seed the flag so the gate added below doesn't interfere.
    await markOnboardingSeen();
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await signInThroughUi('volunteer@demo.isf.local', MOCK_PASSWORD);
    await waitFor(() => expect(screen).toHavePathname('/tasks'));
    expect(screen.getByText('My tasks')).toBeTruthy();
  });

  it('shows a clear error for wrong credentials', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await signInThroughUi('volunteer@demo.isf.local', 'wrong-password');
    await waitFor(() => expect(screen.getByText('E-mail or password is incorrect.')).toBeTruthy());
    expect(screen).toHavePathname('/login');
  });

  it('routes a speaker (R-08) into the shared visitor screens without a redirect loop', async () => {
    await markOnboardingSeen();
    await act(() => authRepository.signIn('speaker@demo.isf.local', MOCK_PASSWORD));
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen).toHavePathname('/schedule'));
    await act(() => router.push('/dashboard'));
    await waitFor(() => expect(screen).toHavePathname('/schedule'));
  });

  it('keeps a visitor out of staff route groups', async () => {
    await markOnboardingSeen();
    await act(() => authRepository.signIn('visitor@demo.isf.local', MOCK_PASSWORD));
    await renderRouter(APP_DIR, { initialUrl: '/dashboard' });
    await waitFor(() => expect(screen).toHavePathname('/home'));
    expect(screen.queryByText('Dashboard')).toBeNull();
  });

  it('sends a signed-in user who has not seen onboarding to /onboarding instead of their role home', async () => {
    // No markOnboardingSeen() here: a fresh device is unseen by default (storage.ts).
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await signInThroughUi('volunteer@demo.isf.local', MOCK_PASSWORD);
    expect(await screen.findByText("Hi, I'm Jatha.")).toBeTruthy();
  });

  it('sends a signed-in user who has already seen onboarding straight to their role home', async () => {
    await markOnboardingSeen();
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await signInThroughUi('volunteer@demo.isf.local', MOCK_PASSWORD);
    await waitFor(() => expect(screen).toHavePathname('/tasks'));
    expect(screen.getByText('My tasks')).toBeTruthy();
  });

  // Regression test for the /onboarding route's Stack.Protected guard (`guard={!!session}` in
  // app/_layout.tsx): OnboardingWalkthrough calls useSession(), which throws if called while
  // signed out, so the guard must unmount the onboarding screen before that happens rather than
  // leave it mounted to call useSession() with a cleared session.
  it('signing out while on /onboarding lands cleanly on /login, without an error boundary', async () => {
    // No markOnboardingSeen(): sign-in routes straight to /onboarding.
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await signInThroughUi('volunteer@demo.isf.local', MOCK_PASSWORD);
    expect(await screen.findByText("Hi, I'm Jatha.")).toBeTruthy();

    await act(() => authRepository.signOut());

    await waitFor(() => expect(screen).toHavePathname('/login'));
    expect(screen.getByTestId('login-screen')).toBeTruthy();
    // The guard must have unmounted OnboardingWalkthrough before useSession() could throw on a
    // cleared session; a thrown render error would have landed here instead (AppErrorBoundary).
    expect(screen.queryByText('Something went wrong')).toBeNull();
  });
});
