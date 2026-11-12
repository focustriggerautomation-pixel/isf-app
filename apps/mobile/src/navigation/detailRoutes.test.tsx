import { join } from 'path';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { router } from 'expo-router';
import { authRepository } from '@/features/auth/repository';
import { MOCK_PASSWORD } from '@/features/auth/mockRepository';

const APP_DIR = join(__dirname, '../../app');

describe('detail routes pushed over the tabs', () => {
  afterEach(async () => {
    await act(() => authRepository.signOut());
  });

  it('desk can open the check-in detail route with a parameter', async () => {
    await act(() => authRepository.signIn('desk@demo.isf.local', MOCK_PASSWORD));
    await renderRouter(APP_DIR, { initialUrl: '/scan' });
    await waitFor(() => expect(screen).toHavePathname('/scan'));
    await act(() => router.push('/(desk)/checkin?registrationId=abc'));
    await waitFor(() => expect(screen).toHavePathname('/checkin'));
  });
});
