import AsyncStorage from '@react-native-async-storage/async-storage';
import { hasSeenOnboarding, markOnboardingSeen, resetOnboarding } from './storage';

describe('onboarding storage', () => {
  afterEach(async () => {
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith('isf:onboarding:')));
  });

  it('is unseen by default, seen after marking, unseen again after reset', async () => {
    expect(await hasSeenOnboarding()).toBe(false);
    await markOnboardingSeen();
    expect(await hasSeenOnboarding()).toBe(true);
    await resetOnboarding();
    expect(await hasSeenOnboarding()).toBe(false);
  });

  it('treats a storage read failure as unseen, never as a crash', async () => {
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('storage unavailable'));
    await expect(hasSeenOnboarding()).resolves.toBe(false);
  });
});
