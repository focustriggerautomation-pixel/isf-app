import { ScrollView, View, useWindowDimensions } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { REGISTRATION_CATEGORY_LABELS, toIstParts } from '@isf/shared';
import { WovenBand } from '@/components/motifs';
import { TAB_BAR_CLEARANCE } from '@/components/sky';
import { useInsets } from '@/components/sky/useInsets';
import { AppText, Banner, EmptyState, ResourceView, StaleBanner } from '@/components/ui';
import { OnHeroProvider } from '@/components/ui/onHero';
import { GUTTER, SKY, useTheme } from '@/theme';
import { useSession } from '@/features/auth';
import { useClaimByEmail, useMyRegistration, usePassToken } from '../hooks/useRegistrations';
import { claimBody } from './RegistrationStatusCard';

const QR_SIZE = 200;
/** The ticket's width: the canvas pass is 350 on a 390 phone. */
const MAX_TICKET = 350;
const BAND_HEIGHT = 94;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Thu 17 Dec, 09:14" (IST). */
function shortDateTime(iso: string): string {
  const p = toIstParts(new Date(iso));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${DAYS[p.weekday]} ${p.day} ${MONTHS[p.month - 1]}, ${pad(p.hour)}:${pad(p.minute)}`;
}

/** The perforation between the code and its stub: a dashed ember thread with a notch at each side. */
function Perforation({ ground }: { ground: string }) {
  return (
    <View style={{ height: 22, justifyContent: 'center' }} aria-hidden>
      <View
        style={{ position: 'absolute', left: -11, width: 22, height: 22, borderRadius: 11, backgroundColor: ground }}
      />
      <View
        style={{ position: 'absolute', right: -11, width: 22, height: 22, borderRadius: 11, backgroundColor: ground }}
      />
      <View
        style={{
          marginHorizontal: 18,
          borderTopWidth: 1.5,
          borderStyle: 'dashed',
          borderColor: 'rgba(232, 112, 66, 0.6)',
        }}
      />
    </View>
  );
}

/**
 * The visitor's event pass (canvas "Event pass"): a ticket on the forest night, the delegate's own
 * ikat across its top. The code encodes only an opaque token; the desk's scan looks it up on the
 * server (§8.3). Available offline once loaded.
 */
export function PassScreen() {
  const { colors, radii, spacing, shadows } = useTheme();
  const insets = useInsets();
  const { width } = useWindowDimensions();
  const reg = useMyRegistration();
  const claim = useClaimByEmail(reg);
  const { email } = useSession();
  const token = usePassToken(reg.data?.status === 'approved' ? reg.data.id : null);
  const ground = SKY.forest;
  const ticket = Math.min(width - GUTTER * 2, MAX_TICKET);

  return (
    <View style={{ flex: 1, backgroundColor: ground }} testID="pass-screen">
      {/* A warm glow under the ticket, as if lit from the desk. */}
      <View
        aria-hidden
        pointerEvents="none"
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '60%' }}
      >
        <Svg width="100%" height="100%">
          <Defs>
            <RadialGradient id="pass-glow" cx="50%" cy="80%" r="60%">
              <Stop offset="0" stopColor={SKY.ember} stopOpacity={0.22} />
              <Stop offset="1" stopColor={SKY.ember} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#pass-glow)" />
        </Svg>
      </View>
      <ScrollView
        contentContainerStyle={{
          paddingTop: Math.max(insets.top + 12, 44),
          paddingBottom: TAB_BAR_CLEARANCE,
          paddingHorizontal: GUTTER,
          gap: spacing.lg,
        }}
      >
        <OnHeroProvider value>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <AppText variant="title" style={{ color: SKY.ivory }} accessibilityRole="header">
              Event pass
            </AppText>
            <AppText variant="caption" style={{ color: SKY.turmeric }}>
              Turn brightness up
            </AppText>
          </View>
          <ResourceView resource={reg}>
            {(r) =>
              !r ? (
                <EmptyState
                  icon="qr-code-outline"
                  title="No registration yet"
                  message={claimBody(claim.state, email)}
                  action={{ label: 'Check again', onPress: claim.check }}
                />
              ) : r.status !== 'approved' ? (
                <EmptyState
                  icon="hourglass-outline"
                  title="Pass not available yet"
                  message="Your pass appears here once event staff approve your registration."
                />
              ) : (
                <OnHeroProvider value={false}>
                  <View
                    style={{
                      width: ticket,
                      alignSelf: 'center',
                      borderRadius: radii.xl,
                      backgroundColor: colors.background,
                      overflow: 'hidden',
                      boxShadow: shadows.raised,
                    }}
                  >
                    {token.data ? (
                      <View style={{ height: BAND_HEIGHT, backgroundColor: SKY.forest }}>
                        <WovenBand
                          seed={`${r.fullName.trim().toLowerCase()}|${r.referenceCode}`}
                          width={ticket}
                          height={BAND_HEIGHT}
                          rowsUsed={2}
                          testID="pass-woven-frame"
                        />
                      </View>
                    ) : null}
                    <View
                      style={{ alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: 4 }}
                    >
                      {token.isStale ? <StaleBanner lastUpdated={token.lastUpdated} /> : null}
                      <AppText variant="person" center style={{ fontSize: 24, lineHeight: 30 }}>
                        {r.fullName}
                      </AppText>
                      <AppText variant="caption" tone="muted" center>
                        {[REGISTRATION_CATEGORY_LABELS[r.category], r.organisation].filter(Boolean).join(', ')}
                      </AppText>
                      <View style={{ marginTop: spacing.md, marginBottom: spacing.md }}>
                        {token.data ? (
                          <View
                            // Black on white regardless of theme: scanners need maximum contrast.
                            style={{
                              padding: 14,
                              backgroundColor: colors.logoTile,
                              borderRadius: radii.lg,
                              borderWidth: 1,
                              borderColor: colors.border,
                            }}
                            accessible
                            accessibilityLabel={`QR pass for ${r.fullName}, reference ${r.referenceCode}`}
                          >
                            <QRCode
                              value={token.data}
                              size={QR_SIZE}
                              color="#000000"
                              backgroundColor="#FFFFFF"
                              ecl="M"
                            />
                          </View>
                        ) : token.status === 'loading' ? (
                          <AppText tone="muted">Loading your pass…</AppText>
                        ) : (
                          <Banner
                            tone="warning"
                            title="Pass unavailable"
                            message="Connect to the internet once to load your pass."
                          />
                        )}
                      </View>
                    </View>
                    <Perforation ground={ground} />
                    <View
                      style={{
                        paddingHorizontal: spacing.lg,
                        paddingTop: spacing.sm,
                        paddingBottom: spacing.lg,
                        gap: spacing.md,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'flex-end',
                          gap: spacing.md,
                        }}
                      >
                        <View style={{ gap: 6, flexShrink: 1 }}>
                          <View
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 8,
                              alignSelf: 'flex-start',
                              height: 30,
                              paddingHorizontal: 12,
                              borderRadius: 999,
                              backgroundColor: r.checkInStatus === 'checked_in' ? SKY.forest : colors.surfaceAlt,
                            }}
                          >
                            <View
                              style={{
                                width: 8,
                                height: 8,
                                transform: [{ rotate: '45deg' }],
                                backgroundColor: r.checkInStatus === 'checked_in' ? SKY.ember : colors.knot,
                              }}
                            />
                            <AppText
                              variant="label"
                              style={{ color: r.checkInStatus === 'checked_in' ? SKY.ivory : colors.text }}
                            >
                              {r.checkInStatus === 'checked_in' ? 'Checked in' : 'Not checked in'}
                            </AppText>
                          </View>
                          {r.checkedInAt ? (
                            <AppText variant="caption" style={{ color: colors.success }}>
                              Checked in {shortDateTime(r.checkedInAt)}
                            </AppText>
                          ) : null}
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <AppText variant="caption" tone="muted">
                            Reference
                          </AppText>
                          <AppText style={{ fontFamily: 'Inter_700Bold', fontSize: 17, letterSpacing: 1.2 }}>
                            {r.referenceCode}
                          </AppText>
                        </View>
                      </View>
                      <AppText variant="caption" tone="muted" center>
                        Show this code at the registration desk. Once loaded, it works without internet.
                      </AppText>
                    </View>
                  </View>
                </OnHeroProvider>
              )
            }
          </ResourceView>
        </OnHeroProvider>
      </ScrollView>
    </View>
  );
}
