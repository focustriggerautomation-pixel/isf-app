import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTheme } from '@/theme';
import { AppText } from './AppText';
import { PressableScale } from './motion';

const KEY_PREFIX = 'isf:guide-dismissed:';

/** Guide cards on screen; told when the tips come back so mounted screens show them at once. */
const resetListeners = new Set<() => void>();

/** Brings back every dismissed guide (Profile → Show app tips again). */
export async function resetGuides(): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith(KEY_PREFIX)));
  } catch {
    // Storage unavailable: the cards still come back for this session below.
  }
  // Tab screens stay mounted, so a card that was dismissed earlier must hear about the reset.
  for (const show of resetListeners) show();
}

interface GuideCardProps {
  /** Stable id; the dismissal is remembered on this device. */
  id: string;
  title: string;
  steps: readonly string[];
}

/** A short, numbered "how this works" panel on linen (canvas "How judging works"), with "Got it" to hide it. */
export function GuideCard({ id, title, steps }: GuideCardProps) {
  const { colors, radii } = useTheme();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(KEY_PREFIX + id)
      .then((v) => active && setVisible(v !== '1'))
      .catch(() => active && setVisible(true));
    const show = () => setVisible(true);
    resetListeners.add(show);
    return () => {
      active = false;
      resetListeners.delete(show);
    };
  }, [id]);

  if (!visible) return null;
  const dismiss = () => {
    setVisible(false);
    AsyncStorage.setItem(KEY_PREFIX + id, '1').catch(() => {});
  };

  return (
    <View
      testID={`guide-${id}`}
      accessibilityRole="summary"
      style={{
        backgroundColor: colors.surfaceAlt,
        borderRadius: radii.lg - 2,
        paddingHorizontal: 14,
        paddingTop: 10,
        paddingBottom: 12,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 30 }}>
        <AppText variant="label" accessibilityRole="header" style={{ flex: 1 }}>
          {title}
        </AppText>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Got it"
          accessibilityHint="Hides these tips. Profile → Show app tips again brings them back."
          onPress={dismiss}
          style={{
            minHeight: 44,
            minWidth: 64,
            paddingHorizontal: 10,
            alignItems: 'flex-end',
            justifyContent: 'center',
          }}
        >
          <AppText variant="label" style={{ color: colors.primary, fontSize: 13 }}>
            Got it
          </AppText>
        </PressableScale>
      </View>
      <View style={{ gap: 6, marginTop: 2 }}>
        {steps.map((step, i) => (
          <View key={step} style={{ flexDirection: 'row', gap: 6 }}>
            <AppText
              style={{ width: 22, color: colors.focus, fontFamily: 'Inter_700Bold', fontSize: 12.5, lineHeight: 17 }}
            >
              {i + 1}
            </AppText>
            <AppText style={{ flex: 1, color: colors.textBody, fontSize: 12.5, lineHeight: 17 }}>{step}</AppText>
          </View>
        ))}
      </View>
    </View>
  );
}
