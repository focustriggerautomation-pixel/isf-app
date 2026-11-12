import { Image, View } from 'react-native';
import { useTheme } from '@/theme';
import { AppText } from './AppText';
import { useOnHero } from './onHero';

const PARTNERS = [
  {
    role: 'Organizer',
    name: 'International Startup Foundation',
    logo: require('../../../assets/branding/isf-logo.png'),
    ratio: 327 / 205,
  },
  {
    role: 'Host institution',
    name: 'GIET University, Gunupur',
    logo: require('../../../assets/branding/giet-logo.png'),
    ratio: 140 / 117,
  },
  {
    role: 'Associated innovation foundation',
    name: 'IncubateX Innovation Foundation',
    logo: require('../../../assets/branding/incubatex-logo.png'),
    ratio: 300 / 223,
  },
] as const;

/** The website's "Convened under the aegis of" strip: each partner's logo on a white tile, with its role. */
export function PartnerLogos() {
  const { colors, radii, spacing } = useTheme();
  const onHero = useOnHero();
  return (
    <View style={{ gap: spacing.sm }} accessibilityRole="summary">
      <AppText variant="eyebrow" tone="muted" center>
        Convened under the aegis of
      </AppText>
      {PARTNERS.map((p) => (
        <View
          key={p.name}
          accessible
          accessibilityLabel={`${p.role}: ${p.name}`}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.md,
            padding: spacing.sm,
            borderRadius: radii.lg,
            borderWidth: 1,
            borderColor: onHero ? colors.heroBorder : colors.border,
            backgroundColor: onHero ? 'transparent' : colors.surface,
          }}
        >
          <View
            style={{
              width: 64,
              height: 52,
              borderRadius: radii.md,
              backgroundColor: colors.logoTile,
              alignItems: 'center',
              justifyContent: 'center',
              padding: spacing.xs,
            }}
          >
            <Image
              source={p.logo}
              resizeMode="contain"
              style={{ width: 54, height: Math.min(44, 54 / p.ratio) }}
              accessibilityIgnoresInvertColors
            />
          </View>
          <View style={{ flex: 1, gap: spacing.xxs }}>
            <AppText variant="eyebrow" tone="accent" style={{ letterSpacing: 1.2, fontSize: 10 }}>
              {p.role}
            </AppText>
            <AppText variant="label">{p.name}</AppText>
          </View>
        </View>
      ))}
    </View>
  );
}
