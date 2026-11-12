import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'isf:onboarding:seen';

/** Whether this device has finished onboarding. A storage failure reads as unseen, never blocks the redirect. */
export async function hasSeenOnboarding(): Promise<boolean> {
  return AsyncStorage.getItem(KEY)
    .then((v) => v === '1')
    .catch(() => false);
}

/** Remembers that onboarding was finished on this device. */
export async function markOnboardingSeen(): Promise<void> {
  await AsyncStorage.setItem(KEY, '1').catch(() => {});
}

/** Makes onboarding show again on this device. */
export async function resetOnboarding(): Promise<void> {
  await AsyncStorage.removeItem(KEY).catch(() => {});
}
