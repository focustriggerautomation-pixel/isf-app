import { Ionicons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { AppText, PressableScale } from '@/components/ui';
import { useOnHero } from '@/components/ui/onHero';
import { useSession } from '@/features/auth';
import { cacheKey, useCachedLiveQuery } from '@/lib/offline';
import { ROLE_GROUP } from '@/navigation/roles';
import { SKY, useTheme } from '@/theme';
import { inboxRepository } from '../inboxRepository';

/**
 * Bell in the header of each role's first screen: a round button, one tap to Notifications. On the
 * sky hero it is a translucent ivory ring with an ember dot for unread (canvas); elsewhere a plain
 * round button with the unread count on a badge.
 */
export function NotificationBell() {
  const { uid, role } = useSession();
  const router = useRouter();
  const { colors, radii, minTouchTarget, shadows } = useTheme();
  const subscribe = useMemo(() => inboxRepository.subscribe(uid), [uid]);
  const inbox = useCachedLiveQuery({ cacheKey: cacheKey(uid, 'inbox'), subscribe, deps: [uid] });
  const unread = (inbox.data ?? []).filter((i) => !i.read).length;
  const onHero = useOnHero();
  if (onHero) {
    return (
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        onPress={() => router.push(`/${ROLE_GROUP[role]}/inbox` as Href)}
        testID="notification-bell"
        scaleTo={0.94}
        style={({ pressed }) => ({
          width: 44,
          height: 44,
          borderRadius: radii.pill,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? 'rgba(252, 251, 248, 0.2)' : 'rgba(252, 251, 248, 0.1)',
          borderWidth: 1,
          borderColor: 'rgba(252, 251, 248, 0.3)',
        })}
      >
        <Ionicons name="notifications-outline" size={20} color={SKY.ivory} importantForAccessibility="no" />
        {unread ? (
          <View
            style={{
              position: 'absolute',
              top: 10,
              right: 11,
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: SKY.ember,
              boxShadow: `0px 0px 0px 2px ${SKY.forest}`,
            }}
          />
        ) : null}
      </PressableScale>
    );
  }
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={unread ? `Notifications, ${unread} unread` : 'Notifications'}
      onPress={() => router.push(`/${ROLE_GROUP[role]}/inbox` as Href)}
      testID="notification-bell"
      style={({ pressed }) => ({
        width: minTouchTarget,
        height: minTouchTarget,
        borderRadius: radii.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        boxShadow: shadows.card,
      })}
    >
      <Ionicons name="notifications-outline" size={22} color={colors.primary} importantForAccessibility="no" />
      {unread ? (
        <View
          style={{
            position: 'absolute',
            top: -4,
            right: -4,
            minWidth: 22,
            height: 22,
            paddingHorizontal: 5,
            borderRadius: radii.pill,
            backgroundColor: colors.cta,
            borderWidth: 2,
            borderColor: colors.background,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <AppText variant="badge" style={{ color: colors.onCta, fontSize: 11, lineHeight: 14 }}>
            {unread > 9 ? '9+' : unread}
          </AppText>
        </View>
      ) : null}
    </PressableScale>
  );
}
