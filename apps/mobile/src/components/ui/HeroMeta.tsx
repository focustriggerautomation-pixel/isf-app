import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import { useTheme } from '@/theme';
import { AppText } from './AppText';
import type { IconName } from './Button';

interface HeroMetaItem {
  icon: IconName;
  label: string;
  /** Icon colour: the website uses gold for dates and terracotta for places. */
  tone?: 'gold' | 'terracotta';
}

/** The website hero's metadata strip (dates, venue) for use inside a hero card. */
export function HeroMeta({ items }: { items: readonly HeroMetaItem[] }) {
  const { colors, spacing } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        columnGap: spacing.lg,
        rowGap: spacing.xs,
        alignSelf: 'center',
      }}
    >
      {items.map((item) => (
        <View key={item.label} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
          <Ionicons
            name={item.icon}
            size={16}
            color={item.tone === 'terracotta' ? colors.swatches.terracotta.solid : colors.onHeroAccent}
            importantForAccessibility="no"
          />
          <AppText variant="label" style={{ color: colors.onHero }}>
            {item.label}
          </AppText>
        </View>
      ))}
    </View>
  );
}

/** The website hero's eyebrow pill: a gold dot, then who organises and hosts. */
export function HeroPill({ text }: { text: string }) {
  const { colors, radii, spacing } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'center',
        gap: spacing.sm,
        paddingVertical: spacing.xs + 2,
        paddingHorizontal: spacing.md,
        borderRadius: radii.pill,
        borderWidth: 1,
        borderColor: colors.heroBorder,
        backgroundColor: colors.heroPanel,
        maxWidth: '100%',
      }}
    >
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.onHeroAccent }} />
      <AppText variant="caption" style={{ color: colors.onHeroMuted, flexShrink: 1 }}>
        {text}
      </AppText>
    </View>
  );
}
