/**
 * Haptic feedback for the moments that commit something: a choice picked, a
 * mark given, an action that succeeded or failed. Always paired with a visual
 * change (haptics are off for many people and absent on most Android
 * hardware), one per user action, and never on scroll or entrance motion.
 */
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const run = (fire: () => Promise<void>) => {
  if (Platform.OS === 'web') return;
  fire().catch(() => {});
};

export const haptics = {
  /** A value ticks to a new choice: chip, mark, toggle. */
  select: () => run(Haptics.selectionAsync),
  /** A primary action lands: submit, check in. */
  tap: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  error: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
