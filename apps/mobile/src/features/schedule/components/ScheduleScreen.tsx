import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { SESSION_KIND_LABELS, istDateKey, toIstParts } from '@isf/shared';
import { RoleHome, TAB_BAR_CLEARANCE } from '@/components/sky';
import { daySelvedge } from '@/components/sky/scene';
import { useInsets } from '@/components/sky/useInsets';
import { AppText, EmptyState, ResourceView } from '@/components/ui';
import { PressableScale } from '@/components/ui/motion';
import { OnHeroProvider } from '@/components/ui/onHero';
import { formatTime, useNow } from '@/lib/time';
import { GUTTER, SKY, useTheme } from '@/theme';
import { dayHeading } from '../dayHeading';
import { eventMoment } from '../eventMoment';
import { useEventDays, useEventInfo, useSessions, useSessionsByDay, type EventDay } from '../hooks/useEventContent';
import type { SessionModel } from '../models';

/**
 * Each day has its own woven palette (canvas "Schedule: a theme for each day"); only this screen
 * takes it on, the rest of the app keeps its own. Days cycle through these in order.
 */
const DAY_THEMES = [
  {
    ground: '#0E2B30',
    accent: '#8FCFB4',
    ink: '#1F6B66',
    tint: '#E2F1EE',
    pal: ['#8FCFB4', '#4E9C94', '#D6B25E', '#FCFBF8', '#2C6A70'],
  },
  {
    ground: '#0D281E',
    accent: '#E87042',
    ink: '#B5552F',
    tint: '#FBEDE6',
    pal: ['#E87042', '#D6B25E', '#FCFBF8', '#C25E38', '#8FCFB4'],
  },
  {
    ground: '#15301B',
    accent: '#B9CF6A',
    ink: '#4D6A1E',
    tint: '#EEF3DA',
    pal: ['#B9CF6A', '#6E9A4A', '#D6B25E', '#FCFBF8', '#3D6B3A'],
  },
  {
    ground: '#2A1B15',
    accent: '#E3A15C',
    ink: '#97561F',
    tint: '#FAEEDD',
    pal: ['#E3A15C', '#D6B25E', '#FCFBF8', '#C25E38', '#8C671B'],
  },
] as const;
type DayTheme = (typeof DAY_THEMES)[number];

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const dayParts = (key: string) => toIstParts(Date.parse(`${key}T12:00:00+05:30`));

/** Today during the event; otherwise the first main day. */
function defaultDay(days: EventDay[]): string {
  const today = istDateKey(Date.now());
  if (days.some((d) => d.key === today)) return today;
  return (days.find((d) => d.caption.startsWith('Day ')) ?? days[0])?.key ?? '';
}

/** "Day 1 · Friday 18 December" or "Welcome dinner · Thursday 17 December". */
function dayEyebrow(d: EventDay | undefined): string {
  if (!d) return '';
  const p = dayParts(d.key);
  return `${d.caption} · ${WEEKDAYS[p.weekday]} ${p.day} ${MONTHS[p.month - 1]}`;
}

/** The day's selvedge under the header: five mirrored wefts in its palette. */
function Selvedge({ dayKey, theme }: { dayKey: string; theme: DayTheme }) {
  const bars = useMemo(() => daySelvedge(dayKey, theme.pal), [dayKey, theme]);
  return (
    <View aria-hidden style={{ height: 25 }}>
      <Svg width="100%" height={25} viewBox="0 0 390 25" preserveAspectRatio="none">
        {bars.map((b, i) => (
          <Path key={i} d={`M${b.x} ${b.y}h${b.w}v3h${-b.w}Z`} fill={b.color} opacity={b.opacity} />
        ))}
      </Svg>
    </View>
  );
}

/** Day picker. `dark`: inside the day-themed header; otherwise on the ivory sheet (speaker view). */
function DayPicker({
  days,
  selected,
  onPick,
  dark,
}: {
  days: EventDay[];
  selected: string;
  onPick: (key: string) => void;
  dark: boolean;
}) {
  const { colors, radii } = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        padding: 6,
        gap: 4,
        borderRadius: radii.lg - 4,
        backgroundColor: dark ? 'rgba(252, 251, 248, 0.06)' : colors.surfaceAlt,
        borderWidth: dark ? 1 : 0,
        borderColor: 'rgba(252, 251, 248, 0.1)',
      }}
    >
      {days.map((d, i) => {
        const on = d.key === selected;
        const theme = DAY_THEMES[i % DAY_THEMES.length]!;
        const p = dayParts(d.key);
        const wd = WEEKDAYS[p.weekday]!.slice(0, 3);
        const fg = dark ? (on ? theme.ink : 'rgba(252, 251, 248, 0.72)') : on ? SKY.ivory : colors.textMuted;
        const num = dark ? (on ? colors.text : SKY.ivory) : on ? SKY.ivory : colors.text;
        return (
          <PressableScale
            key={d.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${WEEKDAYS[p.weekday]} ${p.day} ${MONTHS[p.month - 1]}, ${d.caption}`}
            onPress={() => onPick(d.key)}
            style={{
              flex: 1,
              minHeight: 58,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
              borderRadius: radii.md,
              backgroundColor: on ? (dark ? SKY.ivory : SKY.forest) : 'transparent',
            }}
          >
            <AppText variant="caption" style={{ color: fg, fontFamily: 'Inter_600SemiBold' }}>
              {wd}
            </AppText>
            <AppText style={{ color: num, fontFamily: 'Inter_700Bold', fontSize: 19, lineHeight: 22 }}>{p.day}</AppText>
            {dark ? (
              <View style={{ flexDirection: 'row', gap: 2, marginTop: 2 }}>
                {theme.pal
                  .filter((c) => c !== '#FCFBF8')
                  .slice(0, 3)
                  .map((c) => (
                    <View key={c} style={{ width: 6, height: 2, borderRadius: 1, backgroundColor: c }} />
                  ))}
              </View>
            ) : null}
          </PressableScale>
        );
      })}
    </View>
  );
}

/** Filter chips: the kinds of session the day has (or its tracks). */
function Chips({
  options,
  selected,
  onPick,
}: {
  options: { value: string; label: string }[];
  selected: string;
  onPick: (v: string) => void;
}) {
  const { colors } = useTheme();
  if (options.length < 3) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8, paddingRight: GUTTER }}
    >
      {options.map((o) => {
        const on = o.value === selected;
        return (
          <PressableScale
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onPick(o.value)}
            style={{
              height: 36,
              paddingHorizontal: 14,
              borderRadius: 999,
              justifyContent: 'center',
              backgroundColor: on ? colors.open : colors.surface,
              borderWidth: on ? 0 : 1,
              borderColor: colors.outline,
            }}
          >
            <AppText variant="label" style={{ color: on ? colors.onOpen : colors.text, fontSize: 13.5 }}>
              {o.label}
            </AppText>
          </PressableScale>
        );
      })}
    </ScrollView>
  );
}

const isMine = (s: SessionModel) => s.speakers.some((p) => p.isMe);

function Tag({ label, bg, fg }: { label: string; bg: string; fg: string }) {
  return (
    <View style={{ height: 24, paddingHorizontal: 9, borderRadius: 7, backgroundColor: bg, justifyContent: 'center' }}>
      <AppText variant="badge" style={{ color: fg }}>
        {label}
      </AppText>
    </View>
  );
}

/** One session on the day's thread: time column, a knot, and its card. */
function TimelineItem({ session, now, theme }: { session: SessionModel; now: number; theme: DayTheme }) {
  const { colors, radii, spacing } = useTheme();
  const [open, setOpen] = useState(false);
  const start = Date.parse(session.startAt);
  const end = Date.parse(session.endAt);
  const live = start <= now && end > now;
  const mine = isMine(session);
  const minutes = Math.round((start - now) / 60_000);
  const soon = mine && minutes > 0 && minutes <= 120 ? `Starts in ${minutes} min` : null;
  const venue = session.venueName ?? 'Venue TBA';
  const kind = session.kind ? SESSION_KIND_LABELS[session.kind] : null;
  const card = mine ? colors.hero : colors.surface;
  const ink = mine ? SKY.ivory : colors.text;
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={{ width: 52, paddingTop: 14 }}>
        {session.timeConfirmed ? (
          <>
            <AppText variant="label" style={{ fontVariant: ['tabular-nums'] }}>
              {formatTime(session.startAt)}
            </AppText>
            <AppText variant="caption" tone="muted" style={{ fontSize: 12 }}>
              until
            </AppText>
            <AppText variant="caption" tone="muted" style={{ fontSize: 12, fontVariant: ['tabular-nums'] }}>
              {formatTime(session.endAt)}
            </AppText>
          </>
        ) : (
          <AppText variant="label" tone="muted">
            TBA
          </AppText>
        )}
      </View>
      <View style={{ width: 12, alignItems: 'center' }}>
        <View style={[StyleSheet.absoluteFill, { left: 5.5, width: 1, backgroundColor: colors.handle }]} />
        <View
          style={{
            marginTop: 20,
            width: 9,
            height: 9,
            transform: [{ rotate: '45deg' }],
            backgroundColor: live || mine ? theme.accent : theme.ink,
            boxShadow: live ? `0px 0px 0px 3px ${theme.tint}` : undefined,
          }}
        />
      </View>
      <OnHeroProvider value={mine}>
        <PressableScale
          accessibilityRole={session.description ? 'button' : 'text'}
          disabled={!session.description}
          onPress={() => setOpen((o) => !o)}
          accessibilityLabel={`${session.title}. ${session.timeConfirmed ? `${formatTime(session.startAt)} to ${formatTime(session.endAt)}` : 'Time TBA'}. ${venue}.${live ? ' On now.' : ''}${session.isTentative ? ' Tentative.' : ''}`}
          accessibilityHint={session.description ? (open ? 'Hides details' : 'Shows details') : undefined}
          testID={`session-${session.id}`}
          style={{
            flex: 1,
            marginBottom: spacing.md,
            padding: 14,
            gap: 6,
            borderRadius: radii.lg - 4,
            backgroundColor: card,
            borderWidth: mine ? 0 : 1,
            borderColor: colors.border,
          }}
        >
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {mine ? <Tag label="Your session" bg={SKY.ember} fg={SKY.forest} /> : null}
            {kind && !mine ? <Tag label={kind} bg={theme.tint} fg={theme.ink} /> : null}
            {live ? <Tag label="On now" bg={theme.ink} fg={SKY.ivory} /> : null}
            {soon ? <Tag label={soon} bg="transparent" fg={SKY.ivory} /> : null}
            {session.isTentative ? <Tag label="Tentative" bg={colors.warningBg} fg={colors.warning} /> : null}
            {!session.timeConfirmed ? <Tag label="Time TBA" bg={colors.neutralBg} fg={colors.neutral} /> : null}
            {session.track ? <Tag label={session.track} bg={colors.neutralBg} fg={colors.neutral} /> : null}
          </View>
          <AppText
            variant={mine ? 'person' : 'label'}
            style={{ color: ink, fontSize: mine ? 18 : 15.5, lineHeight: mine ? 24 : 21 }}
          >
            {session.title}
          </AppText>
          <AppText variant="caption" style={{ color: mine ? SKY.lichen : colors.textMuted }}>
            {venue}
          </AppText>
          {session.speakers.length ? (
            <AppText variant="caption" style={{ color: mine ? SKY.lichen : colors.textMuted }}>
              With {session.speakers.map((p) => p.name).join(', ')}
            </AppText>
          ) : null}
          {open && session.description ? (
            <AppText variant="caption" style={{ color: mine ? SKY.ivory : colors.textBody, marginTop: 4 }}>
              {session.description}
            </AppText>
          ) : null}
        </PressableScale>
      </OnHeroProvider>
    </View>
  );
}

/** The red "Now" line across the thread (canvas). */
function NowLine({ now, theme }: { now: number; theme: DayTheme }) {
  return (
    <View
      accessible
      accessibilityLabel={`Now, ${formatTime(now)}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 }}
    >
      <AppText variant="label" style={{ width: 52, color: theme.ink, fontVariant: ['tabular-nums'] }}>
        {formatTime(now)}
      </AppText>
      <View style={{ width: 12, alignItems: 'center' }}>
        <View style={{ width: 11, height: 11, transform: [{ rotate: '45deg' }], backgroundColor: theme.ink }} />
      </View>
      <View style={{ flex: 1, height: 1.5, backgroundColor: theme.ink }} />
      <AppText variant="badge" style={{ color: theme.ink }}>
        Now
      </AppText>
    </View>
  );
}

/** A day's sessions on one thread, the earlier ones folded away, with the "Now" line between. */
function DayTimeline({
  sessions,
  now,
  theme,
  dayKey,
}: {
  sessions: SessionModel[];
  now: number;
  theme: DayTheme;
  dayKey: string;
}) {
  const { colors, radii } = useTheme();
  const [showEarlier, setShowEarlier] = useState(false);
  const today = dayKey === istDateKey(now);
  const earlier = today ? sessions.filter((s) => Date.parse(s.endAt) <= now) : [];
  const rest = today && !showEarlier ? sessions.filter((s) => Date.parse(s.endAt) > now) : sessions;
  const nowIndex = today ? rest.findIndex((s) => Date.parse(s.startAt) > now) : -1;
  return (
    <View>
      {earlier.length ? (
        <PressableScale
          accessibilityRole="button"
          onPress={() => setShowEarlier((v) => !v)}
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            minHeight: 44,
            paddingHorizontal: 14,
            marginBottom: 12,
            marginLeft: 74,
            borderRadius: radii.md,
            backgroundColor: colors.surfaceAlt,
          }}
        >
          <AppText variant="label" style={{ fontSize: 13.5 }}>
            {earlier.length} earlier today
          </AppText>
          <AppText variant="label" style={{ color: theme.ink, fontSize: 13.5 }}>
            {showEarlier ? 'Hide' : 'Show'}
          </AppText>
        </PressableScale>
      ) : null}
      {rest.map((s, i) => (
        <View key={s.id}>
          {i === nowIndex ? <NowLine now={now} theme={theme} /> : null}
          <TimelineItem session={s} now={now} theme={theme} />
        </View>
      ))}
    </View>
  );
}

/**
 * Schedule (canvas "Schedule: a theme for each day"). Every role gets the day-themed header with the
 * day picker and the day's selvedge; speakers get it on the woven sky instead, with their own talk
 * first (canvas "Home: speaker (Schedule tab)"), because Schedule is their home.
 */
export function ScheduleScreen({
  showBack = false,
  speaker = null,
}: {
  showBack?: boolean;
  /** The signed-in speaker: Schedule is their home, on the woven sky. */
  speaker?: { firstName: string } | null;
}) {
  const sessions = useSessions();
  const info = useEventInfo();
  const byDay = useSessionsByDay(sessions.data);
  const days = useEventDays();
  const now = useNow();
  const { colors, radii, spacing } = useTheme();
  const insets = useInsets();
  const [picked, setDay] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');
  const day = picked && days.some((d) => d.key === picked) ? picked : defaultDay(days);
  const index = Math.max(
    0,
    days.findIndex((d) => d.key === day),
  );
  const theme = DAY_THEMES[index % DAY_THEMES.length]!;
  const daySessions = useMemo(() => byDay[day] ?? [], [byDay, day]);
  const heading = dayHeading(daySessions);
  const current = days[index];

  const kinds = [...new Set(daySessions.map((s) => s.kind).filter((k): k is NonNullable<typeof k> => !!k))];
  const tracks = [...new Set(daySessions.map((s) => s.track).filter((t): t is string => !!t))];
  const byKind = kinds.length >= 2;
  const options = byKind
    ? [{ value: 'all', label: 'All' }, ...kinds.map((k) => ({ value: k, label: SESSION_KIND_LABELS[k] }))]
    : [{ value: 'all', label: 'All tracks' }, ...tracks.map((t) => ({ value: t, label: t }))];
  const active = options.some((o) => o.value === filter) ? filter : 'all';
  const shown = active === 'all' ? daySessions : daySessions.filter((s) => (byKind ? s.kind : s.track) === active);
  const pick = (key: string) => {
    setDay(key);
    setFilter('all');
  };

  const body = (
    <ResourceView
      resource={sessions}
      loadingLabel="Loading schedule…"
      isEmpty={(all) => all.length === 0}
      empty={{
        icon: 'calendar-outline',
        title: 'No sessions published yet',
        message: 'Check back closer to the event.',
      }}
    >
      {() =>
        daySessions.length === 0 ? (
          <EmptyState icon="calendar-outline" title="Nothing published for this day yet" />
        ) : (
          <DayTimeline key={`${day}-${active}`} sessions={shown} now={now} theme={theme} dayKey={day} />
        )
      }
    </ResourceView>
  );

  if (speaker && !showBack) {
    const first = speaker.firstName;
    const moment = info.data ? eventMoment(info.data, now) : null;
    const mine = (sessions.data ?? []).filter((s) => isMine(s) && Date.parse(s.endAt) > now)[0];
    return (
      <RoleHome
        variant="tall"
        seed="speaker-home"
        eyebrow={`${greet(now)}${first ? `, ${first}` : ''} · Speaker`}
        title="Schedule"
        subtitle={moment?.eyebrow ?? 'All times in IST'}
        onRefresh={sessions.refresh}
        testID="schedule-screen"
      >
        <DayPicker days={days} selected={day} onPick={pick} dark={false} />
        <Chips options={options} selected={active} onPick={setFilter} />
        {mine ? (
          <View
            style={{
              padding: 14,
              gap: 4,
              borderRadius: radii.lg - 4,
              borderWidth: 1.5,
              borderColor: SKY.ember,
              backgroundColor: colors.emberSoft,
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
              <AppText
                variant="badge"
                style={{ color: colors.swatches.terracotta.ink, letterSpacing: 0.8, textTransform: 'uppercase' }}
              >
                You are speaking
              </AppText>
              {mine.timeConfirmed ? (
                <AppText variant="label" style={{ fontVariant: ['tabular-nums'] }}>
                  {formatTime(mine.startAt)} until {formatTime(mine.endAt)}
                </AppText>
              ) : null}
            </View>
            <AppText variant="person" style={{ fontSize: 19, lineHeight: 25 }}>
              {mine.title}
            </AppText>
            <AppText variant="caption" tone="muted">
              {mine.venueName ?? 'Venue TBA'}
            </AppText>
          </View>
        ) : null}
        {body}
      </RoleHome>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }} testID="schedule-screen">
      <ScrollView contentContainerStyle={{ paddingBottom: TAB_BAR_CLEARANCE }} refreshControl={undefined}>
        <OnHeroProvider value>
          <View style={{ backgroundColor: theme.ground, paddingTop: Math.max(insets.top + 12, 44), gap: spacing.md }}>
            <View style={{ paddingHorizontal: GUTTER, gap: spacing.md }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'flex-end',
                  justifyContent: 'space-between',
                  gap: spacing.md,
                }}
              >
                <View style={{ flex: 1, gap: 4 }}>
                  <AppText
                    style={{
                      color: theme.accent,
                      fontFamily: 'Inter_700Bold',
                      fontSize: 12,
                      letterSpacing: 0.5,
                      textTransform: 'uppercase',
                    }}
                  >
                    {dayEyebrow(current)}
                  </AppText>
                  <AppText variant="title" style={{ color: SKY.ivory }} accessibilityRole="header">
                    Schedule
                  </AppText>
                </View>
                <View
                  style={{
                    height: 30,
                    paddingHorizontal: 10,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: 'rgba(252, 251, 248, 0.5)',
                    justifyContent: 'center',
                  }}
                >
                  <AppText variant="badge" style={{ color: SKY.ivory }}>
                    All times IST
                  </AppText>
                </View>
              </View>
              <DayPicker days={days} selected={day} onPick={pick} dark />
              <View style={{ gap: 2 }}>
                <AppText variant="person" style={{ color: SKY.ivory, fontSize: 18, lineHeight: 24 }}>
                  {heading.title ?? current?.caption ?? 'Programme'}
                </AppText>
                <AppText variant="caption" style={{ color: SKY.lichen }}>
                  {heading.subtitle}
                </AppText>
              </View>
            </View>
            <Selvedge dayKey={day} theme={theme} />
          </View>
        </OnHeroProvider>
        <View
          style={{
            marginTop: -12,
            backgroundColor: colors.background,
            borderTopLeftRadius: radii.xl,
            borderTopRightRadius: radii.xl,
            paddingTop: spacing.xl,
            paddingHorizontal: GUTTER - 4,
            gap: spacing.lg,
          }}
        >
          <Chips options={options} selected={active} onPick={setFilter} />
          {body}
        </View>
      </ScrollView>
    </View>
  );
}

const greet = (now: number) => {
  const h = toIstParts(now).hour;
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};
