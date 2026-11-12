/**
 * A deterministic, seeded ikat-weave pattern generator.
 *
 * Ported from the approved design canvas (`Loom.dc.html`, `InvestorPass.dc.html`):
 * an FNV-1a hash of the seed feeds a mulberry32 PRNG, which drives a mirrored
 * grid of colored cells, each rendered as a stack of "weft" bars (plus a few
 * narrower "accent" bars for cells with an eye-color).
 *
 * Pure and side-effect free: no module-level mutable state, no `Math.random()`.
 *
 * Deliberate deviation from the canvas source: this implementation draws each
 * row's grid cells, then that same row's jitter, then emits that row's bars,
 * before moving to the next row — the canvas source instead draws ALL grid
 * cells for the whole weave first, THEN all jitter for the whole weave in one
 * subsequent loop. Because mulberry32 is a pure sequential PRNG, the two
 * orders consume `random()` differently and so produce different per-seed
 * output. This is confirmed correct and intentional, not a bug to "fix" back
 * to literally match the canvas: the per-row order is what makes a
 * `rowsUsed`-truncated band always match an exact prefix of the full weave
 * (see the `rowsUsed` tests below), an invariant the canvas's own
 * generate-everything-then-jitter-everything order does not guarantee as
 * cleanly. A future "Loom" implementation builds on this exact algorithm and
 * must preserve this per-row order.
 */

export interface WeaveBar {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

interface WeaveOptions {
  seed: string;
  cols?: number;
  rows?: number;
  cellWidth: number;
  cellHeight: number;
  rowsUsed?: number;
  palette?: readonly string[];
}

/** Default grid size, shared with `WovenBand.tsx` (which imports these, rather than redeclaring them). */
export const DEFAULT_COLS = 5;
export const DEFAULT_ROWS = 7;

const DEFAULT_PALETTE = ['#E87042', '#D6B25E', '#FCFBF8', '#C25E38', '#8FCFB4'] as const;

/** Forest-night: the canvas's fixed "eye" accent color, independent of the palette. */
const ACCENT_COLOR = '#081A14';

/** Width fractions (of `cellWidth`) for the 7 stacked weft sub-bars per cell. */
const WEFT_WIDTH_FRACTIONS = [0.24, 0.52, 0.8, 1, 0.8, 0.52, 0.24];

/** Width fractions for the 3 narrower accent bars, occupying sub-bar rows 2-4. */
const ACCENT_WIDTH_FRACTIONS = [0.12, 0.26, 0.12];
const ACCENT_START_ROW = 2;

/** FNV-1a hash of `seed`, folded to an unsigned 32-bit integer. */
function hashSeed(seed: string): number {
  let h = 2166136261;
  for (const ch of seed) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32 PRNG, seeded from `seed`. Each call returns a float in [0, 1). */
function mulberry32(seed: number): () => number {
  let a = seed;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rounds to 1 decimal place, matching the canvas's `f()` coordinate formatter. */
function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

interface Cell {
  /** `null` means an empty cell: no bars are drawn for it. */
  color: string | null;
  accent: string | null;
}

const EMPTY_CELL: Cell = { color: null, accent: null };

/**
 * Generates the weave's bars for one render pass. Pure: calling it twice with
 * identical `opts` yields byte-identical results; nothing is cached or shared
 * between calls.
 */
export function weaveBars(opts: WeaveOptions): WeaveBar[] {
  const cols = opts.cols ?? DEFAULT_COLS;
  const rows = opts.rows ?? DEFAULT_ROWS;
  const rowsUsed = opts.rowsUsed ?? rows;
  const palette = opts.palette ?? DEFAULT_PALETTE;
  const { cellWidth, cellHeight } = opts;

  const random = mulberry32(hashSeed(opts.seed));
  const half = Math.ceil(cols / 2);
  const subBarCount = WEFT_WIDTH_FRACTIONS.length;
  const bh = cellHeight / subBarCount;

  const bars: WeaveBar[] = [];

  for (let y = 0; y < rowsUsed; y++) {
    const row: Cell[] = new Array(cols).fill(EMPTY_CELL);

    // Generate only the left half (+ center, for odd `cols`); the rest mirrors it.
    for (let x = 0; x < half; x++) {
      if (random() < 0.16) {
        row[x] = EMPTY_CELL;
        continue;
      }
      // `palette[0]!`: non-empty by default, and the index is always < palette.length.
      const color = palette[Math.floor(random() * palette.length)] ?? palette[0]!;
      const accent = random() < 0.5 ? (palette[Math.floor(random() * palette.length)] ?? palette[0]!) : null;
      row[x] = { color, accent };
    }
    for (let x = half; x < cols; x++) {
      row[x] = row[cols - 1 - x] ?? EMPTY_CELL;
    }

    const cellTop = y * cellHeight;

    // Draw this row's 7 sub-bar jitter values once, in position order, before
    // rendering any column — every cell in the row shares the same jitter per
    // sub-bar position, so the same per-row random sequence is consumed
    // regardless of `rowsUsed`.
    const jitters: number[] = [];
    for (let i = 0; i < subBarCount; i++) {
      jitters.push((random() - 0.5) * 5);
    }

    for (let x = 0; x < cols; x++) {
      const cell = row[x];
      if (!cell || !cell.color) continue;

      const cx = x * cellWidth + cellWidth / 2;

      for (let i = 0; i < subBarCount; i++) {
        const w = WEFT_WIDTH_FRACTIONS[i]! * cellWidth;
        bars.push({
          x: round1(cx - w / 2 + jitters[i]!),
          y: round1(cellTop + i * bh),
          w: round1(w),
          h: round1(bh),
          color: cell.color,
        });
      }

      if (cell.accent && cell.accent !== cell.color) {
        for (let i = 0; i < ACCENT_WIDTH_FRACTIONS.length; i++) {
          const rowIndex = ACCENT_START_ROW + i;
          const w = ACCENT_WIDTH_FRACTIONS[i]! * cellWidth;
          bars.push({
            x: round1(cx - w / 2 + jitters[rowIndex]!),
            y: round1(cellTop + rowIndex * bh),
            w: round1(w),
            h: round1(bh),
            color: ACCENT_COLOR,
          });
        }
      }
    }
  }

  return bars;
}
