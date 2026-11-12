/**
 * The woven sky behind every role's home (approved design canvas, "Home: …" boards): one cloth of
 * the day where every mark is a weft bar, 3 points thick on a 4-point grid. The sun moves along a
 * stitched arc with the IST time of day and the sky's colours follow it.
 *
 * A line-faithful port of the canvas's `skyAt`, `geo`, `scene` and `strip` (FNV-1a + mulberry32,
 * the same seeded helpers as the Loom), so a seed weaves the same hills as on the canvas. Pure and
 * deterministic: no `Math.random()`, no module state. Coordinates are canvas points on a 390-wide
 * phone; the renderer scales them.
 */

export interface SkyTent {
  x: number;
  y: number;
  w: number;
  /** Wefts in the half diamond. */
  n: number;
}

export interface SkyGeometry {
  /** Hero height. */
  h: number;
  /** Horizon line the hills are measured from. */
  base: number;
  /** Arc: baseline, height and ends. */
  arcY: number;
  amp: number;
  x0: number;
  x1: number;
  sunR: number;
  starY: number;
  stitches: number;
  /** Hill scale (staff heroes are lower). */
  scale: number;
  tents: readonly SkyTent[];
  bunting: { x0: number; x1: number; y: number; sag: number; n: number };
  /** Where the sheet starts (it overlaps the hero by 28). */
  sheetTop: number;
  /** Height of the draggable band at the top of the hero. */
  scrubHeight: number;
}

/** Attendee homes (visitor, startup, speaker): the tall sky. */
export const TALL_SKY: SkyGeometry = {
  h: 340,
  base: 296,
  arcY: 250,
  amp: 96,
  sunR: 22,
  x0: 34,
  x1: 356,
  starY: 108,
  stitches: 44,
  scale: 1,
  tents: [
    { x: 112, y: 286, w: 30, n: 5 },
    { x: 196, y: 274, w: 38, n: 6 },
    { x: 272, y: 290, w: 26, n: 4 },
  ],
  bunting: { x0: 58, x1: 332, y: 256, sag: 13, n: 15 },
  sheetTop: 312,
  scrubHeight: 232,
};

/** Staff homes trade decoration for speed: a lower sky. */
export const COMPACT_SKY: SkyGeometry = {
  h: 268,
  base: 220,
  arcY: 198,
  amp: 56,
  sunR: 16,
  x0: 30,
  x1: 360,
  starY: 66,
  stitches: 34,
  scale: 0.72,
  tents: [
    { x: 116, y: 212, w: 24, n: 4 },
    { x: 196, y: 204, w: 30, n: 5 },
    { x: 268, y: 214, w: 20, n: 3 },
  ],
  bunting: { x0: 64, x1: 326, y: 190, sag: 11, n: 13 },
  sheetTop: 240,
  scrubHeight: 168,
};

/** Width of the canvas phone every coordinate is drawn for. */
export const SKY_WIDTH = 390;
/** The sun's day: it rises at 06:00 and sets at 22:00 (the canvas arc). */
export const DAY_START = 6;
export const DAY_END = 22;

/** FNV-1a over UTF-16 units feeding mulberry32: the canvas's `rng`. */
export function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

function mix(a: string, b: string, k: number): string {
  const p = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const x = p(a);
  const y = p(b);
  return `rgb(${Math.round(x[0]! + (y[0]! - x[0]!) * k)},${Math.round(x[1]! + (y[1]! - x[1]!) * k)},${Math.round(x[2]! + (y[2]! - x[2]!) * k)})`;
}

interface Keyframe {
  h: number;
  g: string;
  gl: string;
  ga: number;
  a: string;
  b: string;
  c: string;
  st: number;
  sun: string;
  s2: string;
  tent: string;
  lamp: number;
}

/** Hand-picked moments of the day (canvas `skyAt`). */
const KEYFRAMES: readonly Keyframe[] = [
  {
    h: 4.5,
    g: '#06140F',
    gl: '#C25E38',
    ga: 0.08,
    a: '#0E2A20',
    b: '#0B231A',
    c: '#081C15',
    st: 1,
    sun: '#FCFBF8',
    s2: '#E9E2D2',
    tent: '#33443C',
    lamp: 1,
  },
  {
    h: 6.3,
    g: '#0B2219',
    gl: '#E87042',
    ga: 0.6,
    a: '#17402F',
    b: '#113225',
    c: '#0B261C',
    st: 0.2,
    sun: '#E87042',
    s2: '#EE9A5C',
    tent: '#8D8672',
    lamp: 0.5,
  },
  {
    h: 8.6,
    g: '#0F2C21',
    gl: '#D6B25E',
    ga: 0.36,
    a: '#1F5A44',
    b: '#174634',
    c: '#103526',
    st: 0,
    sun: '#E89648',
    s2: '#E9BC66',
    tent: '#DDD5C2',
    lamp: 0,
  },
  {
    h: 12.5,
    g: '#113326',
    gl: '#8FCFB4',
    ga: 0.22,
    a: '#24684E',
    b: '#1A503B',
    c: '#123A2A',
    st: 0,
    sun: '#D6B25E',
    s2: '#EBD08C',
    tent: '#EFE9DB',
    lamp: 0,
  },
  {
    h: 16,
    g: '#0F2C21',
    gl: '#D6B25E',
    ga: 0.38,
    a: '#1F5A44',
    b: '#174634',
    c: '#103526',
    st: 0,
    sun: '#E89648',
    s2: '#E9BC66',
    tent: '#DDD5C2',
    lamp: 0,
  },
  {
    h: 17.7,
    g: '#0C2219',
    gl: '#E87042',
    ga: 0.66,
    a: '#173F2F',
    b: '#113124',
    c: '#0B251B',
    st: 0.12,
    sun: '#E87042',
    s2: '#EE9A5C',
    tent: '#8D8672',
    lamp: 0.7,
  },
  {
    h: 19.2,
    g: '#081A14',
    gl: '#C25E38',
    ga: 0.2,
    a: '#10301F',
    b: '#0C261B',
    c: '#091E16',
    st: 0.8,
    sun: '#F2E6CF',
    s2: '#E9E2D2',
    tent: '#3C4D44',
    lamp: 1,
  },
  {
    h: 21,
    g: '#06140F',
    gl: '#C25E38',
    ga: 0.06,
    a: '#0E2A20',
    b: '#0B231A',
    c: '#081C15',
    st: 1,
    sun: '#FCFBF8',
    s2: '#E9E2D2',
    tent: '#33443C',
    lamp: 1,
  },
  {
    h: 24,
    g: '#06140F',
    gl: '#C25E38',
    ga: 0.06,
    a: '#0E2A20',
    b: '#0B231A',
    c: '#081C15',
    st: 1,
    sun: '#FCFBF8',
    s2: '#E9E2D2',
    tent: '#33443C',
    lamp: 1,
  },
];

export interface SkyColours {
  ground: string;
  glow: string;
  glowAlpha: number;
  /** Hill layers, back to front. */
  hills: [string, string, string];
  /** 0 by day, 1 at night: star brightness. */
  stars: number;
  sun: string;
  sunAlt: string;
  tent: string;
  lamp: number;
}

/** The sky at an hour of the day: every colour the cloth needs, blended between keyframes. */
export function skyAt(hour: number): SkyColours {
  const t = Math.max(4.5, Math.min(24, hour));
  let i = 0;
  while (i < KEYFRAMES.length - 2 && KEYFRAMES[i + 1]!.h <= t) i++;
  const A = KEYFRAMES[i]!;
  const B = KEYFRAMES[i + 1]!;
  const k = (t - A.h) / (B.h - A.h);
  const num = (x: number, y: number) => x + (y - x) * k;
  return {
    ground: mix(A.g, B.g, k),
    glow: mix(A.gl, B.gl, k),
    glowAlpha: num(A.ga, B.ga),
    hills: [mix(A.a, B.a, k), mix(A.b, B.b, k), mix(A.c, B.c, k)],
    stars: num(A.st, B.st),
    sun: mix(A.sun, B.sun, k),
    sunAlt: mix(A.s2, B.s2, k),
    tent: mix(A.tent, B.tent, k),
    lamp: num(A.lamp, B.lamp),
  };
}

export interface Bar {
  x: number;
  y: number;
  w: number;
}
export interface HillBar extends Bar {
  layer: 0 | 1 | 2;
}
export interface TentBar extends Bar {
  /** `peak` is the ember weft at the tent's foot; `base` the two wide wefts under it. */
  kind: 'weft' | 'peak' | 'base';
}
export interface Point {
  x: number;
  y: number;
}
export interface Star extends Point {
  color: string;
  size: number;
  /** Twinkle phase, seconds. */
  delay: number;
}
export interface Pennant extends Point {
  color: string;
}

export interface Cloth {
  hills: HillBar[];
  tents: TentBar[];
  lamps: Point[];
  flags: Point[];
  bunting: Pennant[];
  stars: Star[];
}

const BUNTING = ['#E87042', '#D6B25E', '#8FCFB4', '#FCFBF8'] as const;

/** Static cloth geometry: hills, tents, bunting and stars on one shared 4-point weft grid. Build once. */
export function buildCloth(seed: string, G: SkyGeometry): Cloth {
  const r = seededRandom(seed || 'jathara');
  const B = G.base;
  const s = G.scale;
  const P = 4;
  const hills: HillBar[] = [];
  const ridge = [
    (x: number) => B - 30 * s - 16 * s * Math.sin(x / 61 + 0.6) - 7 * s * Math.sin(x / 23 + 2),
    (x: number) => B - 9 * s - 14 * s * Math.sin(x / 83 + 3.4) - 5 * s * Math.sin(x / 31 + 1),
    (x: number) => B + 14 * s - 10 * s * Math.sin(x / 97 + 5.2) - 4 * s * Math.sin(x / 19),
  ];
  for (const L of [0, 1, 2] as const) {
    for (let y = Math.floor((B - 56 * s) / P) * P; y < G.h; y += P) {
      let run: number | null = null;
      for (let x = -8; x <= 398; x += 3) {
        const inside = x <= 392 && ridge[L]!(x) <= y;
        if (inside && run === null) run = x;
        if (!inside && run !== null) {
          const j1 = (r() - 0.5) * 9;
          const j2 = (r() - 0.5) * 9;
          if (x - run > 8) hills.push({ x: round1(run + j1), y, w: round1(x - run - j1 + j2), layer: L });
          run = null;
        }
      }
    }
  }
  // Festival tents: half diamonds, the Loom's motif cut at the waist.
  const tents: TentBar[] = [];
  const lamps: Point[] = [];
  const flags: Point[] = [];
  for (const T of G.tents) {
    const ty = Math.round(T.y / P) * P;
    for (let i = 0; i < T.n; i++) {
      const w = ((i + 1) / T.n) * T.w;
      tents.push({
        x: round1(T.x - w / 2 + (r() - 0.5) * 2.4),
        y: ty + i * P,
        w: round1(w),
        kind: i === T.n - 1 ? 'peak' : 'weft',
      });
    }
    for (let q = 0; q < 2; q++)
      tents.push({ x: round1(T.x - T.w * 0.4), y: ty + (T.n + q) * P, w: round1(T.w * 0.8), kind: 'base' });
    lamps.push({ x: round1(T.x - 2.5), y: ty + T.n * P - 0.4 });
    flags.push({ x: round1(T.x - 0.6), y: ty - 12 });
  }
  const bunting: Pennant[] = [];
  const b = G.bunting;
  for (let n = 0; n <= b.n; n++) {
    const u = n / b.n;
    bunting.push({
      x: round1(b.x0 + (b.x1 - b.x0) * u - 2.5),
      y: round1(b.y + b.sag * 4 * u * (1 - u) - 2.5),
      color: BUNTING[n % 4]!,
    });
  }
  const stars: Star[] = [];
  for (let n = 0; n < 22; n++) {
    const sx = 14 + r() * 362;
    const sy = G.starY - 6 + r() * (B - 70 * s - G.starY);
    const color = r() < 0.7 ? '#D6B25E' : '#FCFBF8';
    const delay = round1(r() * 4);
    const size = r() < 0.3 ? 3.2 : 2.2;
    stars.push({ x: round1(sx), y: round1(sy), color, delay, size });
  }
  return { hills, tents, lamps, flags, bunting, stars };
}

export interface Stitch extends Point {
  /** Degrees, along the arc. */
  angle: number;
  /** Before the sun: gold. After it: faint ivory. */
  done: boolean;
}

export interface Scene {
  colours: SkyColours;
  /** 0 at sunrise, 1 at sunset (may run a little past either end). */
  progress: number;
  sun: Point;
  sunRows: { x: number; y: number; w: number; color: string }[];
  rayOpacity: number;
  starOpacity: number;
  haloOpacity: number;
  glow: { y: number; opacity: number }[];
  stitches: Stitch[];
}

/** Everything the hero needs for one moment: the hour moves the sun, the sky follows it. */
export function scene(hour: number, G: SkyGeometry, cloth: Cloth): Scene {
  const S = skyAt(hour);
  const p = (hour - DAY_START) / (DAY_END - DAY_START);
  const at = (q: number): Point => ({ x: G.x0 + (G.x1 - G.x0) * q, y: G.arcY - G.amp * Math.sin(Math.PI * q) });
  const pc = Math.max(-0.06, Math.min(1.06, p));
  const sp = at(Math.max(0, Math.min(1, pc)));
  if (pc < 0) sp.y += -pc * 300;
  if (pc > 1) sp.y += (pc - 1) * 300;
  const glow = Array.from({ length: 9 }, (_, i) => ({
    y: G.base - 62 * G.scale + i * 8 - 40,
    opacity: Math.round(S.glowAlpha * Math.pow((i + 1) / 9, 1.6) * 100) / 100,
  }));
  const R = G.sunR;
  const sunRows: Scene['sunRows'] = [];
  for (let dy = -R + 1; dy <= R - 1; dy += 4) {
    const hw = Math.sqrt(R * R - dy * dy);
    sunRows.push({
      x: round1(-hw),
      y: round1(dy - 1.3),
      w: round1(hw * 2),
      color: Math.round((dy + R) / 4) % 2 ? S.sunAlt : S.sun,
    });
  }
  const N = G.stitches;
  const stitches: Stitch[] = [];
  for (let n = 0; n <= N; n++) {
    const q = n / N;
    const a = at(q);
    const angle = (Math.atan2(-G.amp * Math.PI * Math.cos(Math.PI * q), G.x1 - G.x0) * 180) / Math.PI;
    stitches.push({ x: round1(a.x), y: round1(a.y), angle: round1(angle), done: q <= pc });
  }
  const night = S.stars;
  return {
    colours: S,
    progress: pc,
    sun: { x: round1(sp.x), y: round1(sp.y) },
    sunRows,
    rayOpacity: Math.round((1 - night) * 100) / 100,
    starOpacity: Math.round(night * 100) / 100,
    haloOpacity: Math.round((0.16 + 0.2 * (1 - night)) * 100) / 100,
    glow,
    stitches,
  };
}

export interface StripSegment {
  n: number;
  color: string;
}
export interface StripBar extends Bar {
  color: string;
}

/** Data, woven: each segment of a count becomes threads of one colour across a strip, `rows` wefts deep. */
export function weaveStrip(segs: readonly StripSegment[], width: number, rows: number, key: string): StripBar[] {
  const r = seededRandom(`strip|${key}`);
  const total = segs.reduce((n, s) => n + s.n, 0);
  const out: StripBar[] = [];
  if (!total) return out;
  for (let y = 0; y < rows; y++) {
    let x = 0;
    for (const s of segs) {
      if (!s.n) continue;
      const w = (s.n / total) * width;
      const a = y % 2 ? 0 : (r() - 0.5) * 3;
      const b = (r() - 0.5) * 3;
      out.push({ x: round1(Math.max(0, x + a)), y: y * 4, w: round1(Math.max(2, w - 2 + b - a)), color: s.color });
      x += w;
    }
  }
  return out;
}

/** `08:30` for 8.5 hours. */
export function hhmm(hours: number): string {
  let m = Math.round(hours * 60);
  const h = Math.floor(m / 60) % 24;
  m = m % 60;
  return `${h < 10 ? '0' : ''}${h}:${m < 10 ? '0' : ''}${m}`;
}

/** The hour of the day in IST (fixed +05:30), as a fraction, whatever the device's time zone. */
export function istHour(now: Date = new Date()): number {
  return (now.getUTCHours() + now.getUTCMinutes() / 60 + now.getUTCSeconds() / 3600 + 5.5) % 24;
}

/** The greeting the hero shows for an hour. */
export function greetingAt(hour: number): string {
  const h = Math.floor(hour);
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export interface SelvedgeBar extends Bar {
  color: string;
  /** Opacity: fainter towards the edges and lower rows. */
  opacity: number;
}

/**
 * A day's selvedge (canvas Schedule, `band`): five wefts of random widths from the day's palette,
 * mirrored about the centre like the Loom's ikat. Deterministic for a day key.
 */
export function daySelvedge(key: string, palette: readonly string[]): SelvedgeBar[] {
  const r = seededRandom(`sj26-day-${key}`);
  const out: SelvedgeBar[] = [];
  const C = SKY_WIDTH / 2;
  for (let y = 0; y < 5; y++) {
    let x = 0;
    const half: { x: number; w: number; color: string }[] = [];
    while (x < C) {
      const w = 8 + r() * 30;
      const gap = r() < 0.25 ? 4 + r() * 8 : 2;
      half.push({ x, w: Math.min(w, C - x), color: palette[Math.floor(r() * palette.length)]! });
      x += w + gap;
    }
    const fade = (cx: number) => Math.round((0.08 + (Math.abs(cx - C) / C) * 0.45 + y * 0.03) * 100) / 100;
    for (const b of half) {
      out.push({
        x: round1(C - b.x - b.w),
        y: y * 5,
        w: round1(b.w),
        color: b.color,
        opacity: 1 - fade(C - b.x - b.w / 2),
      });
      out.push({ x: round1(C + b.x), y: y * 5, w: round1(b.w), color: b.color, opacity: 1 - fade(C + b.x + b.w / 2) });
    }
  }
  return out;
}
