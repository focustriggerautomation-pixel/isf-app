/**
 * Pieces every role's home is built from (approved design canvas, "Home: …" boards). Each piece
 * has one job: the journey thread shows where a person is, the forest card is the one next step,
 * chips count work, tiles open the rest.
 */
import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { AppText } from '@/components/ui/AppText';
import { PressableScale } from '@/components/ui/motion';
import { OnHeroProvider } from '@/components/ui/onHero';
import { useIsOnline, useWriteQueue } from '@/lib/offline';
import { SKY, useTheme } from '@/theme';

/** "Your way in"  ·  "Step 3 of 4": a section title with a caption or action on the right. */
export function SheetSection({ title, right, children }: { title: string; right?: ReactNode; children?: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      <View style={styles.sectionHead}>
        <AppText variant="heading" style={{ fontSize: 16, lineHeight: 21 }}>
          {title}
        </AppText>
        {typeof right === 'string' ? (
          <AppText variant="caption" tone="muted" style={{ fontSize: 12.5 }}>
            {right}
          </AppText>
        ) : (
          right
        )}
      </View>
      {children}
    </View>
  );
}

/** A woven knot: a diamond, filled when reached, ember with a halo when it is the current step. */
export function Knot({ state, size = 10 }: { state: 'done' | 'current' | 'todo'; size?: number }) {
  const { colors } = useTheme();
  const current = state === 'current';
  const s = current ? size + 2 : size;
  return (
    <View
      style={{
        width: s,
        height: s,
        transform: [{ rotate: '45deg' }],
        backgroundColor: state === 'done' ? colors.primary : current ? colors.ember : colors.background,
        borderWidth: state === 'todo' ? 1.6 : 0,
        borderColor: colors.knot,
        boxShadow: current ? '0px 0px 0px 4px rgba(232, 112, 66, 0.22)' : undefined,
      }}
    />
  );
}

export interface ThreadStep {
  label: string;
  /** Right-hand caption: a date, or "Happens when you arrive". */
  detail?: string | null;
  state: 'done' | 'current' | 'todo';
  /** For the current step: what to do now (shown in a forest card on the thread). */
  body?: string | null;
  action?: ReactNode;
}

/**
 * The journey thread (canvas "Your way in"): knots on a thread, moss where it has been walked, the
 * current step lifted into a forest card with its one action.
 */
export function JourneyThread({ steps }: { steps: readonly ThreadStep[] }) {
  const { colors, isDark, radii, spacing } = useTheme();
  const lastDone = steps.reduce((n, s, i) => (s.state === 'done' ? i : n), -1);
  return (
    <View accessibilityRole="list" style={{ paddingLeft: 27, marginTop: spacing.xs }}>
      {steps.map((step, i) => {
        const walked = i <= lastDone;
        const line = (
          <View
            style={[
              styles.threadLine,
              { left: -22, width: walked ? 2 : 1.5, backgroundColor: walked ? colors.primary : colors.handle },
              i === 0 && { top: 12 },
              i === steps.length - 1 && { height: 12 },
            ]}
          />
        );
        if (step.state === 'current') {
          return (
            <View key={step.label} accessibilityRole="text" style={{ marginTop: 2, marginBottom: spacing.sm }}>
              {i > 0 ? (
                <View style={[styles.threadLine, { left: -22, width: 1.5, backgroundColor: colors.handle }]} />
              ) : null}
              <View style={{ position: 'absolute', left: -28, top: 16 }}>
                <Knot state="current" />
              </View>
              <OnHeroProvider value>
                <View
                  style={{
                    backgroundColor: colors.hero,
                    // At night the panel keeps its edge with a faint gold hairline (canvas "Forest night").
                    borderWidth: isDark ? 1 : 0,
                    borderColor: colors.heroBorder,
                    borderRadius: radii.lg - 4,
                    paddingVertical: spacing.md,
                    paddingHorizontal: 14,
                    gap: spacing.xs,
                  }}
                >
                  <AppText variant="label" style={{ color: SKY.ivory, fontSize: 15 }}>
                    {step.label}
                  </AppText>
                  {step.body ? (
                    <AppText variant="caption" style={{ color: SKY.lichen }}>
                      {step.body}
                    </AppText>
                  ) : null}
                  {step.action ? <View style={{ marginTop: 6 }}>{step.action}</View> : null}
                </View>
              </OnHeroProvider>
            </View>
          );
        }
        return (
          <View key={step.label} accessibilityRole="text" style={styles.threadRow}>
            {line}
            <View style={{ position: 'absolute', left: -27, top: 9 }}>
              <Knot state={step.state} />
            </View>
            <AppText variant="label" tone={step.state === 'todo' ? 'muted' : 'default'} style={{ flexShrink: 1 }}>
              {step.label}
            </AppText>
            {step.detail ? (
              <AppText variant="caption" tone="muted" style={{ fontSize: 12.5, fontVariant: ['tabular-nums'] }}>
                {step.detail}
              </AppText>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/** The thread once walked (canvas "You're in. Welcome to the Jathara."): every knot tied, in a row. */
export function KnotRow({ labels, title, caption }: { labels: readonly string[]; title: string; caption?: string }) {
  const { colors, radii, spacing } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${title} ${labels.join(', ')}: all done.`}
      style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radii.lg }]}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.sm }}>
        <AppText variant="person" style={{ fontSize: 17, lineHeight: 24, flexShrink: 1 }}>
          {title}
        </AppText>
        {caption ? (
          <AppText variant="badge" style={{ color: colors.accent }}>
            {caption}
          </AppText>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginTop: spacing.md }}>
        {labels.map((label, i) => (
          <View key={label} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
            <View style={{ height: 22, width: '100%', justifyContent: 'center', alignItems: 'center' }}>
              {i > 0 ? <View style={[styles.rowLine, { right: '50%', backgroundColor: colors.primary }]} /> : null}
              {i < labels.length - 1 ? (
                <View style={[styles.rowLine, { left: '50%', backgroundColor: colors.primary }]} />
              ) : null}
              <View style={[styles.tick, { backgroundColor: colors.primary }]}>
                <Ionicons name="checkmark" size={14} color={colors.onPrimary} />
              </View>
            </View>
            <AppText variant="caption" center style={{ fontSize: 12, lineHeight: 16 }} numberOfLines={2}>
              {label}
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

/** A forest card: big tabular time on the left, what happens on the right (canvas "19:30 TONIGHT"). */
export function TimeCard({
  time,
  caption,
  title,
  body,
  onPress,
  accessibilityLabel,
}: {
  time: string;
  caption: string;
  title: string;
  body?: string | null;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const { colors, isDark, radii, spacing } = useTheme();
  const content = (
    <>
      <View style={{ alignItems: 'center', minWidth: 72, gap: 2 }}>
        <AppText
          style={{
            color: SKY.ivory,
            fontFamily: 'Inter_600SemiBold',
            fontSize: 22,
            lineHeight: 26,
            fontVariant: ['tabular-nums'],
          }}
        >
          {time}
        </AppText>
        <AppText variant="badge" style={{ color: SKY.turmeric, letterSpacing: 0.6, textTransform: 'uppercase' }}>
          {caption}
        </AppText>
      </View>
      <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: 'rgba(252, 251, 248, 0.2)' }} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="person" style={{ color: SKY.ivory, fontSize: 18, lineHeight: 24 }}>
          {title}
        </AppText>
        {body ? (
          <AppText variant="caption" style={{ color: SKY.lichen }}>
            {body}
          </AppText>
        ) : null}
      </View>
    </>
  );
  const style: ViewStyle = {
    backgroundColor: colors.hero,
    borderWidth: isDark ? 1 : 0,
    borderColor: colors.heroBorder,
    borderRadius: radii.lg,
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  };
  return (
    <OnHeroProvider value>
      {onPress ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          onPress={onPress}
          style={style}
        >
          {content}
        </PressableScale>
      ) : (
        <View style={style} accessible accessibilityLabel={accessibilityLabel}>
          {content}
        </View>
      )}
    </OnHeroProvider>
  );
}

/** A small card that opens something (canvas "Venues, helpdesk & FAQs", "Announcements"). */
export function LinkTile({
  title,
  subtitle,
  serif = false,
  onPress,
  style,
}: {
  title: string;
  subtitle?: string | null;
  /** The event's own words (the edition) are set in the serif italic. */
  serif?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, radii } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        {
          borderRadius: radii.lg,
          borderColor: colors.border,
          backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
        },
        style,
      ]}
    >
      <AppText variant="label" style={{ fontSize: 13.5 }} numberOfLines={2}>
        {title}
      </AppText>
      {subtitle ? (
        <AppText
          variant="caption"
          tone="muted"
          numberOfLines={1}
          style={
            serif
              ? { fontFamily: 'LibreBaskerville_400Regular_Italic', fontSize: 11.5, lineHeight: 15 }
              : { fontSize: 12, lineHeight: 15 }
          }
        >
          {subtitle}
        </AppText>
      ) : null}
    </PressableScale>
  );
}

export type ChipTone = 'open' | 'review' | 'blocked' | 'overdue' | 'done' | 'ember';

/** Count chips (canvas "6 OPEN", "2 TO REVIEW", "1 BLOCKED"): colour, word and number together. */
export function CountChip({ label, tone }: { label: string; tone: ChipTone }) {
  const { colors } = useTheme();
  const palette: Record<ChipTone, { fg: string; bg: string }> = {
    open: { fg: colors.success, bg: colors.successBg },
    review: { fg: colors.warning, bg: colors.warningBg },
    blocked: { fg: colors.danger, bg: colors.dangerBg },
    overdue: { fg: colors.swatches.terracotta.ink, bg: colors.swatches.terracotta.tint },
    done: { fg: colors.neutral, bg: colors.neutralBg },
    ember: { fg: SKY.forest, bg: SKY.ember },
  };
  const p = palette[tone];
  return (
    <View style={[styles.chip, { backgroundColor: p.bg }]}>
      <AppText style={[styles.chipText, { color: p.fg }]}>{label.toUpperCase()}</AppText>
    </View>
  );
}

/** A person in a row: initials, a caption over their name, and an action (canvas "Your volunteer"). */
export function PersonRow({
  name,
  caption,
  action,
  tint = 'gold',
}: {
  name: string;
  caption: string;
  action?: ReactNode;
  tint?: 'gold' | 'mint' | 'ember';
}) {
  const { colors, radii } = useTheme();
  const well = {
    gold: { bg: colors.swatches.gold.tint, fg: colors.swatches.gold.ink },
    mint: { bg: colors.primarySoft, fg: colors.primary },
    ember: { bg: colors.swatches.terracotta.tint, fg: colors.swatches.terracotta.ink },
  }[tint];
  return (
    <View
      style={[styles.person, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radii.lg }]}
    >
      <Initials name={name} bg={well.bg} fg={well.fg} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="caption" tone="muted" style={{ fontSize: 12, lineHeight: 16 }}>
          {caption}
        </AppText>
        <AppText variant="label" numberOfLines={1}>
          {name}
        </AppText>
      </View>
      {action}
    </View>
  );
}

export function Initials({ name, bg, fg, size = 38 }: { name: string; bg: string; fg: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  return (
    <View
      aria-hidden
      importantForAccessibility="no"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <AppText style={{ color: fg, fontFamily: 'Inter_700Bold', fontSize: 13 }}>{initials || '·'}</AppText>
    </View>
  );
}

/** A plain list row on a hairline: diamond bullet, title, body and a right caption (canvas "Latest"). */
export function NewsRow({
  title,
  body,
  meta,
  important = false,
  last = false,
  onPress,
}: {
  title: string;
  body?: string | null;
  meta?: string | null;
  important?: boolean;
  last?: boolean;
  onPress?: () => void;
}) {
  const { colors, spacing } = useTheme();
  const inner = (
    <>
      <View
        style={{
          width: 8,
          height: 8,
          marginTop: 6,
          transform: [{ rotate: '45deg' }],
          backgroundColor: important ? colors.ember : colors.accent,
        }}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'baseline' }}>
          <AppText variant="label" style={{ flex: 1 }} numberOfLines={2}>
            {title}
          </AppText>
          {meta ? (
            <AppText variant="caption" tone="muted" style={{ fontSize: 12 }}>
              {meta}
            </AppText>
          ) : null}
        </View>
        {body ? (
          <AppText variant="caption" tone="muted" numberOfLines={2}>
            {body}
          </AppText>
        ) : null}
      </View>
    </>
  );
  const style: ViewStyle = {
    flexDirection: 'row',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
    borderColor: colors.border,
  };
  return onPress ? (
    <PressableScale accessibilityRole="button" onPress={onPress} style={style}>
      {inner}
    </PressableScale>
  ) : (
    <View style={style}>{inner}</View>
  );
}

/**
 * Offline and waiting writes, said plainly (canvas "Offline. 1 change will sync when you reconnect.").
 * Failed changes point to Profile, where they can be retried or discarded.
 */
export function PendingSyncBanner() {
  const { colors, radii } = useTheme();
  const { items } = useWriteQueue();
  const online = useIsOnline();
  const pending = items.filter((i) => i.status !== 'failed').length;
  const failed = items.length - pending;
  if (online && items.length === 0) return null;
  const plural = (n: number) => `${n} change${n === 1 ? '' : 's'}`;
  const text = failed
    ? `${plural(failed)} could not sync. Open Profile to try again.`
    : pending
      ? `${online ? '' : 'Offline. '}${plural(pending)} will sync ${online ? 'in a moment' : 'when you reconnect'}.`
      : 'Offline. Changes you make will sync when you reconnect.';
  return (
    <View
      accessibilityRole="alert"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: radii.md,
        backgroundColor: failed ? colors.dangerBg : colors.warningBg,
      }}
    >
      <Ionicons
        name={failed ? 'alert-circle-outline' : 'cloud-offline-outline'}
        size={18}
        color={failed ? colors.danger : colors.warning}
        importantForAccessibility="no"
      />
      <AppText variant="caption" style={{ flex: 1, color: failed ? colors.danger : colors.warning }}>
        {text}
      </AppText>
    </View>
  );
}

/** A plain card on a hairline (canvas `.card`: white, #ECE6DB border, 20 radius, flat). */
export function SheetCard({
  children,
  style,
  onPress,
  accessibilityLabel,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const { colors, radii } = useTheme();
  const base = [styles.card, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radii.lg }];
  return onPress ? (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [...base, pressed && { backgroundColor: colors.surfaceAlt }, style]}
    >
      {children}
    </PressableScale>
  ) : (
    <View style={[...base, style]}>{children}</View>
  );
}

const styles = StyleSheet.create({
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 30 },
  threadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 8,
    paddingTop: 6,
    paddingBottom: 10,
  },
  threadLine: { position: 'absolute', top: 0, bottom: 0 },
  rowLine: { position: 'absolute', height: 2, width: '50%', top: 10 },
  tick: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  card: { borderWidth: 1, padding: 16 },
  tile: { flex: 1, minHeight: 52, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8, justifyContent: 'center' },
  chip: { height: 21, paddingHorizontal: 7, borderRadius: 6, justifyContent: 'center' },
  chipText: { fontFamily: 'Inter_700Bold', fontSize: 10.5, letterSpacing: 0.3 },
  person: {
    minHeight: 60,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 8,
  },
});
