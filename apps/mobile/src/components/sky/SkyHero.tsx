import { memo, useMemo, useState, type ReactNode } from 'react';
import { PanResponder, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Defs, G, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { AppText } from '@/components/ui/AppText';
import { OnHeroProvider } from '@/components/ui/onHero';
import { useReducedMotion } from '@/components/ui/useReducedMotion';
import { GUTTER, SKY, useTheme } from '@/theme';
import {
  SKY_WIDTH,
  buildCloth,
  greetingAt,
  hhmm,
  scene as sceneAt,
  type Bar,
  type Cloth,
  type Scene,
  type SkyGeometry,
} from './scene';
import { useInsets } from './useInsets';
import { useSkyClock } from './useSkyClock';

/** The header's top on a phone without a status bar inset (canvas: 44). */
const HEADER_TOP = 44;

/** Height of every weft bar (canvas `.wf`: 3 points on a 4-point grid). */
const WEFT = 3;

/** Many bars of one colour as one path: a frame repaints three hill colours, not hundreds of nodes. */
const barsPath = (bars: readonly Bar[], h = WEFT) => bars.map((b) => `M${b.x} ${b.y}h${b.w}v${h}h${-b.w}Z`).join('');

/** A small bar centred on (x, y), rotated by `angle` degrees: one arc stitch. */
function stitchPath(x: number, y: number, angle: number): string {
  const rad = (angle * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const pts = [
    [-3, -1],
    [3, -1],
    [3, 1],
    [-3, 1],
  ].map(([dx, dy]) => `${(x + dx! * c - dy! * s).toFixed(1)} ${(y + dx! * s + dy! * c).toFixed(1)}`);
  return `M${pts.join('L')}Z`;
}

/** A 5-point diamond pennant (canvas bunting) with its top-left corner at (x, y). */
const pennant = (x: number, y: number) => {
  const cx = x + 2.5;
  const cy = y + 2.5;
  const r = 3.5;
  return `M${cx} ${cy - r}L${cx + r} ${cy}L${cx} ${cy + r}L${cx - r} ${cy}Z`;
};

interface StaticPaths {
  hills: [string, string, string];
  tents: string;
  peaks: string;
  flags: string;
  bunting: { d: string; color: string }[];
}

function staticPaths(cloth: Cloth): StaticPaths {
  const layer = (l: 0 | 1 | 2) => barsPath(cloth.hills.filter((b) => b.layer === l));
  const byColor = new Map<string, string>();
  for (const p of cloth.bunting) byColor.set(p.color, (byColor.get(p.color) ?? '') + pennant(p.x, p.y));
  return {
    hills: [layer(0), layer(1), layer(2)],
    tents: barsPath(cloth.tents.filter((t) => t.kind !== 'peak')),
    peaks: barsPath(cloth.tents.filter((t) => t.kind === 'peak')),
    flags: cloth.flags.map((f) => `M${f.x} ${f.y}h1.4v12h-1.4Z`).join(''),
    bunting: [...byColor].map(([color, d]) => ({ color, d })),
  };
}

/** The cloth of one moment: ground, glow, stars, bunting, the stitched arc, the woven sun, hills, tents. */
const SkyCloth = memo(function SkyCloth({
  geometry,
  cloth,
  paths,
  moment,
  width,
  height,
}: {
  geometry: SkyGeometry;
  cloth: Cloth;
  paths: StaticPaths;
  moment: Scene;
  width: number;
  height: number;
}) {
  const S = moment.colours;
  const R = geometry.sunR;
  const done = moment.stitches.filter((s) => s.done);
  const todo = moment.stitches.filter((s) => !s.done);
  const rays = Array.from({ length: 8 }, (_, k) => {
    const a = (k * 45 * Math.PI) / 180;
    // Canvas: 2 × 11 bars, 27 from the centre, pointing outwards.
    const x1 = moment.sun.x - Math.sin(a) * 27;
    const y1 = moment.sun.y + Math.cos(a) * 27;
    const x2 = moment.sun.x - Math.sin(a) * 38;
    const y2 = moment.sun.y + Math.cos(a) * 38;
    return `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }).join('');
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${SKY_WIDTH} ${geometry.h}`} preserveAspectRatio="xMidYMax meet">
      <Defs>
        <RadialGradient id="sky-halo" cx="50%" cy="50%" r="50%">
          <Stop offset="0.35" stopColor={S.sun} stopOpacity={moment.haloOpacity} />
          <Stop offset="1" stopColor={S.sun} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect x={-200} y={0} width={SKY_WIDTH + 400} height={geometry.h} fill={S.ground} />
      {moment.glow.map((g) => (
        <Rect key={g.y} x={-200} y={g.y} width={SKY_WIDTH + 400} height={8} fill={S.glow} opacity={g.opacity} />
      ))}
      {moment.starOpacity > 0
        ? cloth.stars.map((s, i) => (
            <Circle
              key={i}
              cx={s.x + s.size / 2}
              cy={s.y + s.size / 2}
              r={s.size / 2}
              fill={s.color}
              opacity={moment.starOpacity}
            />
          ))
        : null}
      {paths.bunting.map((b) => (
        <Path key={b.color} d={b.d} fill={b.color} opacity={0.85} />
      ))}
      <Path d={todo.map((s) => stitchPath(s.x, s.y, s.angle)).join('')} fill={SKY.ivory} opacity={0.26} />
      <Path d={done.map((s) => stitchPath(s.x, s.y, s.angle)).join('')} fill={SKY.turmeric} opacity={0.95} />
      <Circle cx={moment.sun.x} cy={moment.sun.y} r={R * 2.9} fill="url(#sky-halo)" />
      <G>
        {moment.sunRows.map((r) => (
          <Rect
            key={r.y}
            x={moment.sun.x + r.x}
            y={moment.sun.y + r.y}
            width={r.w}
            height={WEFT}
            rx={1.5}
            fill={r.color}
          />
        ))}
      </G>
      {moment.rayOpacity > 0 ? (
        <Path d={rays} stroke={S.sun} strokeWidth={2} strokeLinecap="round" opacity={moment.rayOpacity} />
      ) : null}
      {paths.hills.map((d, l) => (
        <Path key={l} d={d} fill={S.hills[l]} />
      ))}
      <Path d={paths.tents} fill={S.tent} />
      <Path d={paths.peaks} fill={SKY.ember} />
      <Path d={paths.flags} fill={SKY.turmeric} opacity={0.7} />
      {S.lamp > 0
        ? cloth.lamps.map((l, i) => (
            <G key={i} opacity={S.lamp}>
              <Circle cx={l.x + 2.5} cy={l.y + 2.5} r={7} fill={SKY.lamp} opacity={0.25} />
              <Circle cx={l.x + 2.5} cy={l.y + 2.5} r={2.5} fill={SKY.lamp} />
            </G>
          ))
        : null}
    </Svg>
  );
});

export type SkyVariant = 'tall' | 'compact';

export interface SkyHeroProps {
  geometry: SkyGeometry;
  /** Seeds the hills (canvas: "visitor-home", "desk-home", …). */
  seed: string;
  /** Small gold capitals above the title ("9 days to go · 17 to 20 December"). */
  eyebrow?: string | null;
  /** Serif title. A function receives the greeting for the hour shown ("Good morning"). */
  title: string | ((greeting: string) => string);
  /** Lichen line under the title; the clock and the drag hint follow it. */
  subtitle?: string | null;
  /** Usually the notification bell. */
  headerRight?: ReactNode;
  testID?: string;
}

/**
 * The woven sky hero (canvas "Home: …" boards): the live IST hour drawn as a cloth, the event's warp
 * held steady on every role's home. Drag (or tap) the sky to see the day; it glides back to now.
 * Screen readers get an adjustable control that moves the sun by a quarter hour.
 */
export function SkyHero({ geometry, seed, eyebrow, title, subtitle, headerRight, testID }: SkyHeroProps) {
  const { spacing } = useTheme();
  // Without a provider (unit tests, some embeds) the hero simply has no inset.
  const insets = useInsets();
  const { width: windowWidth } = useWindowDimensions();
  const [width, setWidth] = useState(windowWidth);
  const reduced = useReducedMotion();
  const clock = useSkyClock(reduced);
  const cloth = useMemo(() => buildCloth(seed, geometry), [seed, geometry]);
  const paths = useMemo(() => staticPaths(cloth), [cloth]);
  const moment = sceneAt(clock.hour, geometry, cloth);
  // Phones scale the 390-point cloth to their width; wide screens keep it at most 1.25× and centre it.
  const scale = Math.min(width / SKY_WIDTH, 1.25);
  const height = geometry.h * scale;
  const clockText = hhmm(clock.hour);
  const heading = typeof title === 'function' ? title(greetingAt(clock.hour)) : title;

  const { grab, drag, release } = clock;
  const responder = useMemo(() => {
    // A touch's x on the band, as a fraction of the arc (the cloth is centred on wide screens).
    const toFraction = (x: number) => {
      const canvasX = (x - (width - SKY_WIDTH * scale) / 2) / scale;
      return (canvasX - geometry.x0) / (geometry.x1 - geometry.x0);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      // Horizontal drags move the sun; vertical ones stay with the page's scroll.
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > Math.abs(g.dy) && Math.abs(g.dx) > 4,
      onPanResponderTerminationRequest: (_e, g) => Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderGrant: (e) => grab(toFraction(e.nativeEvent.locationX)),
      onPanResponderMove: (e, g) => {
        if (Math.abs(g.dx) >= 4) drag(toFraction(e.nativeEvent.locationX));
      },
      onPanResponderRelease: () => release(),
      onPanResponderTerminate: () => release(),
    });
  }, [width, scale, geometry, grab, drag, release]);

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const sunLeft = (width - SKY_WIDTH * scale) / 2 + moment.sun.x * scale;
  const sunTop = insets.top + moment.sun.y * scale;

  return (
    <View
      onLayout={onLayout}
      testID={testID}
      style={{ height: insets.top + height, backgroundColor: moment.colours.ground }}
    >
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }} aria-hidden>
        <SkyCloth geometry={geometry} cloth={cloth} paths={paths} moment={moment} width={width} height={height} />
      </View>
      {clock.showLabel ? (
        <View
          pointerEvents="none"
          style={[
            styles.label,
            { left: sunLeft - 28, top: Math.max(insets.top + 4, sunTop - geometry.sunR * scale - 30) },
          ]}
        >
          <AppText variant="badge" style={{ color: SKY.forest, fontVariant: ['tabular-nums'] }}>
            {clockText}
          </AppText>
        </View>
      ) : null}
      <View
        {...responder.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`Move the sun along the day. Now showing ${clockText}.`}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => clock.nudge(e.nativeEvent.actionName === 'increment' ? 0.25 : -0.25)}
        testID="sky-scrub"
        style={{ position: 'absolute', left: 0, right: 0, top: insets.top, height: geometry.scrubHeight * scale }}
      />
      <OnHeroProvider value>
        <View
          pointerEvents="box-none"
          style={[
            styles.header,
            { top: Math.max(insets.top + spacing.md, HEADER_TOP), left: GUTTER, right: spacing.lg, gap: spacing.md },
          ]}
        >
          <View pointerEvents="none" style={{ flex: 1, gap: 5, minWidth: 0 }}>
            {eyebrow ? (
              <AppText style={styles.eyebrow} numberOfLines={2}>
                {eyebrow}
              </AppText>
            ) : null}
            <AppText variant="title" style={styles.title} accessibilityRole="header">
              {heading}
            </AppText>
            <AppText style={styles.subtitle}>
              {subtitle ? `${subtitle}\n` : ''}
              <AppText style={styles.clock}>{clockText}</AppText> · drag the sky to move the day
            </AppText>
          </View>
          {headerRight}
        </View>
      </OnHeroProvider>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { position: 'absolute', flexDirection: 'row', alignItems: 'flex-start' },
  eyebrow: {
    color: SKY.turmeric,
    fontFamily: 'Inter_700Bold',
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  title: { color: SKY.ivory, fontSize: 25, lineHeight: 31 },
  subtitle: { color: SKY.lichen, fontSize: 13, lineHeight: 18 },
  clock: { color: SKY.turmeric, fontFamily: 'Inter_600SemiBold', fontSize: 13, fontVariant: ['tabular-nums'] },
  label: {
    position: 'absolute',
    width: 56,
    height: 22,
    borderRadius: 11,
    backgroundColor: SKY.ivory,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
