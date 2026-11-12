/**
 * Push notifications via Expo's push service (native builds only). The push
 * carries no sensitive data; opening it routes to the in-app inbox, which
 * reads details under row-level security (§11). Expo Go, web, simulators and
 * builds without push credentials fall back silently to the in-app inbox,
 * which updates live without push.
 */
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { getSupabase } from './supabase';

type NotificationsModule = typeof import('expo-notifications');
type DeviceModule = typeof import('expo-device');

function load(): { n: NotificationsModule; device: DeviceModule } | null {
  if (Platform.OS === 'web') return null;
  try {
    /* eslint-disable @typescript-eslint/no-require-imports */
    return {
      n: require('expo-notifications') as NotificationsModule,
      device: require('expo-device') as DeviceModule,
    };
    /* eslint-enable @typescript-eslint/no-require-imports */
  } catch {
    return null;
  }
}

const deviceId = (token: string) => token.replace(/[^A-Za-z0-9]/g, '').slice(0, 140);

async function saveToken(uid: string, token: string) {
  const { error } = await getSupabase()
    .from('devices')
    .upsert({ user_id: uid, device_id: deviceId(token), token, platform: Platform.OS === 'ios' ? 'ios' : 'android' });
  if (error) throw error;
}

interface PushRegistration {
  unregister: () => Promise<void>;
  stop: () => void;
}

/**
 * Ask for permission, register this device's Expo push token for the user and
 * call `onOpen` when a notification is tapped. Never throws.
 */
export async function registerForPush(
  uid: string,
  onOpen: (data: Record<string, string>) => void,
): Promise<PushRegistration | null> {
  const mods = load();
  if (!mods) return null;
  const { n, device } = mods;
  try {
    if (!device.isDevice) return null;
    n.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
    if (Platform.OS === 'android') {
      // Android 13+ only shows the permission prompt once a channel exists.
      await n.setNotificationChannelAsync('default', { name: 'Event updates', importance: n.AndroidImportance.HIGH });
    }
    const current = await n.getPermissionsAsync();
    const status = current.granted ? current : await n.requestPermissionsAsync();
    if (!status.granted) return null;
    const projectId =
      (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId ??
      Constants.easConfig?.projectId;
    if (!projectId) return null;
    const token = (await n.getExpoPushTokenAsync({ projectId })).data;
    await saveToken(uid, token);

    const toData = (raw: unknown) =>
      Object.fromEntries(Object.entries((raw ?? {}) as Record<string, unknown>).map(([k, v]) => [k, String(v ?? '')]));
    const sub = n.addNotificationResponseReceivedListener((response) =>
      onOpen(toData(response.notification.request.content.data)),
    );
    const initial = await n.getLastNotificationResponseAsync();
    if (initial) onOpen(toData(initial.notification.request.content.data));
    return {
      stop: () => sub.remove(),
      unregister: async () => {
        await getSupabase()
          .from('devices')
          .delete()
          .match({ user_id: uid, device_id: deviceId(token) })
          .then(
            () => undefined,
            () => undefined,
          );
      },
    };
  } catch {
    return null;
  }
}
