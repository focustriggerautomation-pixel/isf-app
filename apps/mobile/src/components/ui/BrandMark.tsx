import { Image, View } from 'react-native';
import { useTheme } from '@/theme';
import { AppText } from './AppText';
import { useOnHero } from './onHero';

// Official ISF logo (from the event website), shown on a white tile as the site does.
const ISF_LOGO = require('../../../assets/branding/isf-logo.png');
const LOGO_RATIO = 327 / 205;

/**
 * The event's identity. `lg` is the website hero lockup: logo tile, gold motto,
 * "ISF STARTUP JATHARA 2026" with a gold year, and the italic edition name.
 * `md` is the logo with the event name; `sm` the logo alone. The event's name, edition and motto come
 * from the caller (events live in the database, R-07); without one, only the organiser is shown.
 */
export interface BrandEvent {
  name: string;
  edition?: string | null;
  tagline?: string | null;
}

const ORGANISER = 'International Startup Foundation (ISF)';

export function BrandMark({ size = 'md', event }: { size?: 'sm' | 'md' | 'lg'; event?: BrandEvent | null }) {
  const { colors, radii, spacing, typography, fonts } = useTheme();
  const onHero = useOnHero();
  const logoWidth = size === 'lg' ? 150 : size === 'md' ? 112 : 72;
  const tile = (
    <View
      style={{
        backgroundColor: colors.logoTile,
        borderRadius: radii.md,
        padding: size === 'sm' ? spacing.xs : spacing.sm,
        borderWidth: 1,
        borderColor: onHero ? colors.heroBorder : colors.border,
      }}
    >
      <Image
        source={ISF_LOGO}
        style={{ width: logoWidth, height: logoWidth / LOGO_RATIO }}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
      />
    </View>
  );
  if (size === 'sm') {
    return (
      <View accessible accessibilityLabel={`${ORGANISER} logo`}>
        {tile}
      </View>
    );
  }
  const name = event?.name ?? ORGANISER;
  const [title, year] = [name.replace(/\s*\d{4}$/, ''), name.match(/\d{4}$/)?.[0] ?? ''];
  return (
    <View
      style={{ alignItems: 'center', gap: spacing.md }}
      accessible
      accessibilityLabel={[name, event?.edition, event?.tagline].filter(Boolean).join('. ')}
    >
      {tile}
      {size === 'lg' ? (
        <View style={{ alignItems: 'center', gap: spacing.xs }}>
          {event?.tagline ? (
            <AppText variant="eyebrow" tone="accent" center>
              {event.tagline}
            </AppText>
          ) : null}
          <AppText center style={[typography.display, { color: onHero ? colors.onHero : colors.text }]}>
            {title.toUpperCase()}{' '}
            <AppText style={[typography.display, { color: onHero ? colors.onHeroAccent : colors.accent }]}>
              {year}
            </AppText>
          </AppText>
          {event?.edition ? (
            <AppText variant="subtitle" center tone="muted">
              {event.edition}
            </AppText>
          ) : null}
        </View>
      ) : (
        <View style={{ alignItems: 'center', gap: spacing.xxs }}>
          <AppText variant="heading" center>
            {name}
          </AppText>
          {event?.edition ? (
            <AppText variant="caption" tone="muted" center style={{ fontFamily: fonts.serifItalic }}>
              {event.edition}
            </AppText>
          ) : null}
        </View>
      )}
    </View>
  );
}
