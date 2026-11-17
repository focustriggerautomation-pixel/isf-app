import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRouter, type Href } from 'expo-router';
import { useRef } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { RoleHome } from '@/components/sky';
import { AppText, Banner, Button } from '@/components/ui';
import { NotificationBell } from '@/features/announcements';
import { RoleGuide } from '@/navigation/roleGuides';
import { useIsOnline } from '@/lib/offline';
import { SKY, useTheme } from '@/theme';
import { useCheckIn } from '../hooks/useCheckIn';
import { CheckInResultCard } from './CheckInResultCard';

/** One gold corner of the viewfinder (canvas: 30 × 30, 2.5 thick, rounded). */
function Corner({ at }: { at: 'tl' | 'tr' | 'bl' | 'br' }) {
  const top = at[0] === 't';
  const left = at[1] === 'l';
  return (
    <View
      style={{
        position: 'absolute',
        width: 30,
        height: 30,
        [top ? 'top' : 'bottom']: 54,
        [left ? 'left' : 'right']: 66,
        borderColor: SKY.turmeric,
        borderTopWidth: top ? 2.5 : 0,
        borderBottomWidth: top ? 0 : 2.5,
        borderLeftWidth: left ? 2.5 : 0,
        borderRightWidth: left ? 0 : 2.5,
        borderTopLeftRadius: top && left ? 6 : 0,
        borderTopRightRadius: top && !left ? 6 : 0,
        borderBottomLeftRadius: !top && left ? 6 : 0,
        borderBottomRightRadius: !top && !left ? 6 : 0,
      }}
    />
  );
}

/** The viewfinder's frame: four gold corners, the ember scan wefts and the promise underneath. */
function Viewfinder() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Corner at="tl" />
      <Corner at="tr" />
      <Corner at="bl" />
      <Corner at="br" />
      <View style={[styles.weft, { bottom: 42, left: 70, right: 70, backgroundColor: SKY.ember }]} />
      <View style={[styles.weft, { bottom: 37, left: 92, right: 92, backgroundColor: SKY.turmeric, opacity: 0.8 }]} />
      <AppText
        variant="caption"
        center
        style={{ position: 'absolute', bottom: 12, left: 0, right: 0, color: SKY.lichen }}
      >
        Checks in as soon as the code is read
      </AppText>
    </View>
  );
}

/**
 * Desk home (canvas "Home: desk (Scan pass)"). The scanned text is sent as-is to the checkIn
 * function, which validates it as an opaque token — nothing in the QR is trusted (§8.3).
 */
export function ScanScreen() {
  const router = useRouter();
  const online = useIsOnline();
  const { spacing, radii, colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const { state, run, reset } = useCheckIn();
  const lastScan = useRef<{ value: string; at: number } | null>(null);
  const paused = state.kind !== 'idle';

  const onScanned = ({ data }: { data: string }) => {
    if (paused || !online) return;
    const now = Date.now();
    // Ignore the same code re-read by the camera within 3 s.
    if (lastScan.current && lastScan.current.value === data && now - lastScan.current.at < 3000) return;
    lastScan.current = { value: data, at: now };
    void run({ token: data.trim() });
  };

  const cameraUnavailable = Platform.OS === 'web' || (permission && !permission.granted && !permission.canAskAgain);
  const live = !cameraUnavailable && !!permission?.granted;

  return (
    <RoleHome
      variant="compact"
      seed="desk-home"
      eyebrow="Registration desk"
      title="Scan pass"
      subtitle="Point the camera at the visitor's QR code"
      headerRight={<NotificationBell />}
      testID="scan-screen"
    >
      {!online ? (
        <Banner tone="danger" title="Offline" message="Check-in needs a connection; it is never saved for later." />
      ) : null}
      <View
        style={{ height: 330, borderRadius: radii.lg, overflow: 'hidden', backgroundColor: colors.scanner }}
        accessibilityLabel={live ? 'QR scanner' : 'Camera off'}
      >
        {live ? (
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={paused ? undefined : onScanned}
            accessibilityLabel="QR scanner"
          />
        ) : null}
        <Viewfinder />
      </View>
      {cameraUnavailable || !permission?.granted ? (
        <AppText tone="muted" variant="caption" style={{ fontSize: 14, lineHeight: 20 }}>
          Camera unavailable? Use the{' '}
          <AppText
            variant="caption"
            accessibilityRole="link"
            onPress={() => router.push('/(desk)/search' as Href)}
            style={{
              fontSize: 14,
              color: colors.primary,
              fontFamily: 'Inter_700Bold',
              textDecorationLine: 'underline',
            }}
          >
            Search
          </AppText>{' '}
          tab to find the visitor by name or reference code.
        </AppText>
      ) : null}
      {!cameraUnavailable && !permission?.granted ? (
        <Button label="Allow camera" variant="secondary" onPress={requestPermission} />
      ) : null}
      {permission && !permission.granted && !permission.canAskAgain && Platform.OS !== 'web' ? (
        <Button
          label="Open app settings to allow camera"
          variant="secondary"
          onPress={() => Linking.openSettings()}
          style={{ marginTop: 8 }}
        />
      ) : null}
      {state.kind === 'working' ? <AppText tone="muted">Checking…</AppText> : null}
      <CheckInResultCard state={state} />
      {state.kind === 'done' || state.kind === 'error' ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {state.kind === 'done' ? (
            <Button
              label={state.response.registration.volunteerName ? 'Change volunteer' : 'Assign volunteer'}
              variant="secondary"
              onPress={() =>
                router.push(`/(desk)/assign?registrationId=${state.response.registration.registrationId}` as Href)
              }
              style={{ flex: 1, paddingHorizontal: spacing.sm }}
            />
          ) : null}
          <Button label="Scan next" onPress={reset} style={{ flex: 1, paddingHorizontal: spacing.sm }} />
        </View>
      ) : null}
      <RoleGuide role="desk" />
    </RoleHome>
  );
}

const styles = StyleSheet.create({
  weft: { position: 'absolute', height: 3, borderRadius: 1.5 },
});
