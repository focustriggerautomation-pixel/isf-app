import { Link } from 'expo-router';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { useWindowDimensions, View, type TextInput } from 'react-native';
import { loginInput } from '@isf/shared';
import { SauraFigures, TempleBorder, WovenBand } from '@/components/motifs';
import Svg, { Path } from 'react-native-svg';
import { seededRandom } from '@/components/sky/scene';
import { useInsets } from '@/components/sky/useInsets';
import {
  AppText,
  Banner,
  BrandMark,
  Button,
  HeroMeta,
  HeroPill,
  PartnerLogos,
  Screen,
  TextField,
} from '@/components/ui';
import { OnHeroProvider } from '@/components/ui/onHero';
import { toUserMessage } from '@/lib/errors';
import { useZodForm } from '@/lib/forms';
import { GUTTER, SKY, useTheme } from '@/theme';
import { useEventInfo } from '@/features/schedule/hooks/useEventContent';
import { useAuth } from '../hooks/useAuth';

/** Height of the woven-band strip along the hero's bottom edge (dp). */
const WOVEN_BAND_HEIGHT = 16;

const day = (key: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${key}T00:00:00Z`),
  );
/** "18 Dec – 20 Dec 2026" from the event's dates (R-07). */
const dateRange = (from: string, to: string) => `${day(from)} – ${day(to)} ${to.slice(0, 4)}`;

/** Lanterns hung over the hero (canvas "Sign in"): thin gold threads, each ending in a diamond. */
function Lanterns({ width }: { width: number }) {
  const lamps = useMemo(() => {
    const r = seededRandom('jathara-lanterns');
    return Array.from({ length: 14 }, (_, i) => ({
      x: Math.round(((i + 0.5) / 14) * 390 + (r() - 0.5) * 18),
      y: Math.round(40 + r() * 200),
      ember: r() < 0.3,
    }));
  }, []);
  const threads = lamps.map((l) => `M${l.x} 0V${l.y}`).join('');
  const diamond = (l: { x: number; y: number }) =>
    `M${l.x} ${l.y - 4}L${l.x + 4} ${l.y}L${l.x} ${l.y + 4}L${l.x - 4} ${l.y}Z`;
  return (
    <View aria-hidden pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height: 260 }}>
      <Svg width={width} height={260} viewBox="0 0 390 260" preserveAspectRatio="xMidYMin slice">
        <Path d={threads} stroke={SKY.turmeric} strokeWidth={0.6} opacity={0.35} />
        <Path
          d={lamps
            .filter((l) => !l.ember)
            .map(diamond)
            .join('')}
          fill={SKY.turmeric}
          opacity={0.9}
        />
        <Path
          d={lamps
            .filter((l) => l.ember)
            .map(diamond)
            .join('')}
          fill={SKY.ember}
          opacity={0.9}
        />
      </Svg>
    </View>
  );
}

export function LoginScreen() {
  const { signIn } = useAuth();
  // The current event (R-07): name, host, dates and branding come from the database.
  const event = useEventInfo();
  const { colors, radii, spacing } = useTheme();
  const insets = useInsets();
  const { width: windowWidth } = useWindowDimensions();
  // The hero Card's own rendered width (it's narrower than the window on tablet/web,
  // where Screen.tsx caps content at its MAX_CONTENT_WIDTH) — captured via onLayout so
  // the woven band below can fill it edge-to-edge instead of a wider, truncated guess.
  // Jest's test renderer never fires onLayout, so `heroWidth` stays null there; the
  // `windowWidth` fallback covers that (and the brief-first-paint) case.
  const [heroWidth, setHeroWidth] = useState<number | null>(null);
  const form = useZodForm(loginInput, { email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  const submit = async () => {
    const data = form.validate();
    if (!data) return;
    setBusy(true);
    try {
      await signIn(data.email, data.password);
    } catch (e) {
      form.setFormError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen testID="login-screen" edges={[]}>
      {/* The event's hero, full bleed (canvas "Sign in"): lanterns hanging over the night forest,
          then the fixed lockup with the current event's own facts (R-07). */}
      <View
        onLayout={(e) => setHeroWidth(e.nativeEvent.layout.width)}
        testID="login-hero"
        style={{
          marginHorizontal: -GUTTER,
          marginTop: -spacing.md,
          paddingTop: Math.max(insets.top + 12, 44),
          paddingBottom: spacing.xxl + 30,
          paddingHorizontal: GUTTER,
          gap: spacing.lg,
          backgroundColor: SKY.forest,
          overflow: 'hidden',
        }}
      >
        <Lanterns width={heroWidth ?? windowWidth} />
        <OnHeroProvider value>
          {event.data?.host ? <HeroPill text={`Organised by ISF, hosted at ${event.data.host}`} /> : null}
          <BrandMark size="lg" event={event.data} />
          {event.data?.startDate ? (
            <HeroMeta
              items={[
                { icon: 'calendar-outline', label: dateRange(event.data.startDate, event.data.endDate) },
                { icon: 'location-outline', label: event.data.host, tone: 'terracotta' },
              ]}
            />
          ) : null}
        </OnHeroProvider>
        {/* Thresholds: the temple border marks the foot of the hero, where you step into the event. */}
        <TempleBorder
          color={SKY.turmeric}
          height={14}
          opacity={0.6}
          style={{ position: 'absolute', left: 0, right: 0, bottom: 28 }}
        />
        {/* Ikat weave seeded from the event's stable id (never a person: sign-in has none yet). */}
        <WovenBand
          seed={event.data?.id ?? 'isf-startup-jathara'}
          width={heroWidth ?? windowWidth}
          height={WOVEN_BAND_HEIGHT}
          rowsUsed={1}
          style={{ position: 'absolute', left: 0, right: 0, bottom: 44, opacity: 0.5 }}
          testID="login-hero-weave"
        />
      </View>
      {/* The form rises over the hero on an ivory sheet. */}
      <View
        style={{
          marginHorizontal: -GUTTER,
          // Screen spaces its children by spacing.lg: the cap reaches back over that gap and the
          // hero's padding, and is tall enough that no sliver of the hero shows beneath it.
          marginTop: -spacing.xxl - spacing.lg,
          height: spacing.xxl + spacing.lg,
          borderTopLeftRadius: radii.xl,
          borderTopRightRadius: radii.xl,
          backgroundColor: colors.background,
        }}
      />
      <AppText variant="title" style={{ marginTop: -spacing.xxl - spacing.sm, fontSize: 32, lineHeight: 38 }}>
        Sign in
      </AppText>
      {form.errors._form ? <Banner tone="danger" title="Could not sign in" message={form.errors._form} /> : null}
      <TextField
        label="E-mail"
        value={form.values.email}
        onChangeText={(t) => form.setField('email', t)}
        error={form.errors.email}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        testID="login-email"
      />
      <TextField
        ref={passwordRef}
        label="Password"
        value={form.values.password}
        onChangeText={(t) => form.setField('password', t)}
        error={form.errors.password}
        secureTextEntry
        autoComplete="password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        testID="login-password"
      />
      <Button label="Sign in" onPress={submit} loading={busy} testID="login-submit" />
      <View style={{ gap: spacing.sm, alignItems: 'center' }}>
        <Link href="/forgot-password" accessibilityRole="link" style={{ padding: spacing.sm }}>
          <AppText tone="primary" variant="label">
            Forgot password?
          </AppText>
        </Link>
        <Link href="/register" accessibilityRole="link" style={{ padding: spacing.sm }}>
          <AppText tone="primary" variant="label">
            New visitor? Create an account
          </AppText>
        </Link>
      </View>
      <SauraFigures color={colors.primary} height={38} opacity={0.45} style={{ marginVertical: spacing.sm }} />
      <PartnerLogos />
      <Link href="/privacy" accessibilityRole="link" style={{ padding: spacing.sm, alignSelf: 'center' }}>
        <AppText tone="muted" variant="caption">
          Privacy Policy
        </AppText>
      </Link>
    </Screen>
  );
}
