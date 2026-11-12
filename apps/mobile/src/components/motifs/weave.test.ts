import { weaveBars } from './weave';

describe('weaveBars', () => {
  it('is deterministic: the same seed always produces byte-identical bars', () => {
    const a = weaveBars({ seed: 'meera kapoor|jth-4k7q2', cellWidth: 56, cellHeight: 52 });
    const b = weaveBars({ seed: 'meera kapoor|jth-4k7q2', cellWidth: 56, cellHeight: 52 });
    expect(a).toEqual(b);
  });

  it('produces a different pattern for a different seed', () => {
    const a = weaveBars({ seed: 'meera kapoor|jth-4k7q2', cellWidth: 56, cellHeight: 52 });
    const b = weaveBars({ seed: 'arjun das|jth-9x1p3', cellWidth: 56, cellHeight: 52 });
    expect(a).not.toEqual(b);
  });

  it('every bar stays within the cols x cellWidth / rows x cellHeight canvas', () => {
    const bars = weaveBars({ seed: 'x', cellWidth: 56, cellHeight: 52 });
    for (const b of bars) {
      expect(b.x).toBeGreaterThanOrEqual(-10); // jitter can push a bar slightly past a cell's edge, never far
      expect(b.x + b.w).toBeLessThanOrEqual(5 * 56 + 10);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.y + b.h).toBeLessThanOrEqual(7 * 52);
      expect(['#E87042', '#D6B25E', '#FCFBF8', '#C25E38', '#8FCFB4', '#081A14']).toContain(b.color);
    }
  });

  it('rowsUsed limits generation to a prefix of rows, for a compact band (InvestorPass usage)', () => {
    const full = weaveBars({ seed: 'x', cellWidth: 70, cellHeight: 44 });
    const band = weaveBars({ seed: 'x', cellWidth: 70, cellHeight: 44, rowsUsed: 2 });
    expect(band.every((b) => b.y < 2 * 44)).toBe(true);
    expect(full.some((b) => b.y >= 2 * 44)).toBe(true);
  });

  it('handles an empty seed and a very long seed without throwing', () => {
    expect(() => weaveBars({ seed: '', cellWidth: 56, cellHeight: 52 })).not.toThrow();
    expect(() => weaveBars({ seed: 'x'.repeat(5000), cellWidth: 56, cellHeight: 52 })).not.toThrow();
  });

  // Pins the exact, current, confirmed-correct output as canonical going forward. The
  // original canvas source isn't available in this repo to compare byte-for-byte against,
  // so this fixture was generated once by running `weaveBars` itself (seed:
  // 'fixture-seed-42', cellWidth: 56, cellHeight: 52) and hardcoded here — a legitimate way
  // to lock in a verified-correct algorithm (see weave.ts's header comment on the
  // deliberate per-row RNG-order ruling this protects).
  it('matches a pinned, exact fixture for a fixed seed (locks the canonical algorithm)', () => {
    const bars = weaveBars({ seed: 'fixture-seed-42', cellWidth: 56, cellHeight: 52 });
    expect(bars).toEqual(FIXTURE_SEED_42_BARS);
  });

  it('rowsUsed:2 produces exactly the prefix of the full weave with y < 2 * cellHeight (not just bounded by it)', () => {
    const full = weaveBars({ seed: 'fixture-seed-42', cellWidth: 70, cellHeight: 44 });
    const band = weaveBars({ seed: 'fixture-seed-42', cellWidth: 70, cellHeight: 44, rowsUsed: 2 });
    const expectedPrefix = full.filter((b) => b.y < 2 * 44);
    expect(band).toEqual(expectedPrefix);
  });
});

/**
 * Exact fixture for seed 'fixture-seed-42', cellWidth: 56, cellHeight: 52 (5 cols x 7
 * rows, defaults). Generated once by running `weaveBars` and capturing its output —
 * see the test above.
 */
const FIXTURE_SEED_42_BARS = [
  { x: 20.2, y: 0, w: 13.4, h: 7.4, color: '#C25E38' },
  { x: 12.4, y: 7.4, w: 29.1, h: 7.4, color: '#C25E38' },
  { x: 6.2, y: 14.9, w: 44.8, h: 7.4, color: '#C25E38' },
  { x: 1.8, y: 22.3, w: 56, h: 7.4, color: '#C25E38' },
  { x: 5, y: 29.7, w: 44.8, h: 7.4, color: '#C25E38' },
  { x: 14.4, y: 37.1, w: 29.1, h: 7.4, color: '#C25E38' },
  { x: 21.6, y: 44.6, w: 13.4, h: 7.4, color: '#C25E38' },
  { x: 25.2, y: 14.9, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 22.6, y: 22.3, w: 14.6, h: 7.4, color: '#081A14' },
  { x: 24, y: 29.7, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 132.2, y: 0, w: 13.4, h: 7.4, color: '#D6B25E' },
  { x: 124.4, y: 7.4, w: 29.1, h: 7.4, color: '#D6B25E' },
  { x: 118.2, y: 14.9, w: 44.8, h: 7.4, color: '#D6B25E' },
  { x: 113.8, y: 22.3, w: 56, h: 7.4, color: '#D6B25E' },
  { x: 117, y: 29.7, w: 44.8, h: 7.4, color: '#D6B25E' },
  { x: 126.4, y: 37.1, w: 29.1, h: 7.4, color: '#D6B25E' },
  { x: 133.6, y: 44.6, w: 13.4, h: 7.4, color: '#D6B25E' },
  { x: 137.2, y: 14.9, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 134.6, y: 22.3, w: 14.6, h: 7.4, color: '#081A14' },
  { x: 136, y: 29.7, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 244.2, y: 0, w: 13.4, h: 7.4, color: '#C25E38' },
  { x: 236.4, y: 7.4, w: 29.1, h: 7.4, color: '#C25E38' },
  { x: 230.2, y: 14.9, w: 44.8, h: 7.4, color: '#C25E38' },
  { x: 225.8, y: 22.3, w: 56, h: 7.4, color: '#C25E38' },
  { x: 229, y: 29.7, w: 44.8, h: 7.4, color: '#C25E38' },
  { x: 238.4, y: 37.1, w: 29.1, h: 7.4, color: '#C25E38' },
  { x: 245.6, y: 44.6, w: 13.4, h: 7.4, color: '#C25E38' },
  { x: 249.2, y: 14.9, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 246.6, y: 22.3, w: 14.6, h: 7.4, color: '#081A14' },
  { x: 248, y: 29.7, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 19.5, y: 52, w: 13.4, h: 7.4, color: '#C25E38' },
  { x: 15.2, y: 59.4, w: 29.1, h: 7.4, color: '#C25E38' },
  { x: 6.8, y: 66.9, w: 44.8, h: 7.4, color: '#C25E38' },
  { x: -1.6, y: 74.3, w: 56, h: 7.4, color: '#C25E38' },
  { x: 6.3, y: 81.7, w: 44.8, h: 7.4, color: '#C25E38' },
  { x: 14, y: 89.1, w: 29.1, h: 7.4, color: '#C25E38' },
  { x: 20.1, y: 96.6, w: 13.4, h: 7.4, color: '#C25E38' },
  { x: 131.5, y: 52, w: 13.4, h: 7.4, color: '#E87042' },
  { x: 127.2, y: 59.4, w: 29.1, h: 7.4, color: '#E87042' },
  { x: 118.8, y: 66.9, w: 44.8, h: 7.4, color: '#E87042' },
  { x: 110.4, y: 74.3, w: 56, h: 7.4, color: '#E87042' },
  { x: 118.3, y: 81.7, w: 44.8, h: 7.4, color: '#E87042' },
  { x: 126, y: 89.1, w: 29.1, h: 7.4, color: '#E87042' },
  { x: 132.1, y: 96.6, w: 13.4, h: 7.4, color: '#E87042' },
  { x: 243.5, y: 52, w: 13.4, h: 7.4, color: '#C25E38' },
  { x: 239.2, y: 59.4, w: 29.1, h: 7.4, color: '#C25E38' },
  { x: 230.8, y: 66.9, w: 44.8, h: 7.4, color: '#C25E38' },
  { x: 222.4, y: 74.3, w: 56, h: 7.4, color: '#C25E38' },
  { x: 230.3, y: 81.7, w: 44.8, h: 7.4, color: '#C25E38' },
  { x: 238, y: 89.1, w: 29.1, h: 7.4, color: '#C25E38' },
  { x: 244.1, y: 96.6, w: 13.4, h: 7.4, color: '#C25E38' },
  { x: 18.8, y: 104, w: 13.4, h: 7.4, color: '#E87042' },
  { x: 15.3, y: 111.4, w: 29.1, h: 7.4, color: '#E87042' },
  { x: 5, y: 118.9, w: 44.8, h: 7.4, color: '#E87042' },
  { x: -1.3, y: 126.3, w: 56, h: 7.4, color: '#E87042' },
  { x: 4.2, y: 133.7, w: 44.8, h: 7.4, color: '#E87042' },
  { x: 13.8, y: 141.1, w: 29.1, h: 7.4, color: '#E87042' },
  { x: 23.3, y: 148.6, w: 13.4, h: 7.4, color: '#E87042' },
  { x: 24.1, y: 118.9, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 19.4, y: 126.3, w: 14.6, h: 7.4, color: '#081A14' },
  { x: 23.3, y: 133.7, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 130.8, y: 104, w: 13.4, h: 7.4, color: '#E87042' },
  { x: 127.3, y: 111.4, w: 29.1, h: 7.4, color: '#E87042' },
  { x: 117, y: 118.9, w: 44.8, h: 7.4, color: '#E87042' },
  { x: 110.7, y: 126.3, w: 56, h: 7.4, color: '#E87042' },
  { x: 116.2, y: 133.7, w: 44.8, h: 7.4, color: '#E87042' },
  { x: 125.8, y: 141.1, w: 29.1, h: 7.4, color: '#E87042' },
  { x: 135.3, y: 148.6, w: 13.4, h: 7.4, color: '#E87042' },
  { x: 242.8, y: 104, w: 13.4, h: 7.4, color: '#E87042' },
  { x: 239.3, y: 111.4, w: 29.1, h: 7.4, color: '#E87042' },
  { x: 229, y: 118.9, w: 44.8, h: 7.4, color: '#E87042' },
  { x: 222.7, y: 126.3, w: 56, h: 7.4, color: '#E87042' },
  { x: 228.2, y: 133.7, w: 44.8, h: 7.4, color: '#E87042' },
  { x: 237.8, y: 141.1, w: 29.1, h: 7.4, color: '#E87042' },
  { x: 247.3, y: 148.6, w: 13.4, h: 7.4, color: '#E87042' },
  { x: 248.1, y: 118.9, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 243.4, y: 126.3, w: 14.6, h: 7.4, color: '#081A14' },
  { x: 247.3, y: 133.7, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 21, y: 156, w: 13.4, h: 7.4, color: '#8FCFB4' },
  { x: 14.2, y: 163.4, w: 29.1, h: 7.4, color: '#8FCFB4' },
  { x: 7.3, y: 170.9, w: 44.8, h: 7.4, color: '#8FCFB4' },
  { x: -0.9, y: 178.3, w: 56, h: 7.4, color: '#8FCFB4' },
  { x: 6.7, y: 185.7, w: 44.8, h: 7.4, color: '#8FCFB4' },
  { x: 14.4, y: 193.1, w: 29.1, h: 7.4, color: '#8FCFB4' },
  { x: 18.9, y: 200.6, w: 13.4, h: 7.4, color: '#8FCFB4' },
  { x: 77, y: 156, w: 13.4, h: 7.4, color: '#D6B25E' },
  { x: 70.2, y: 163.4, w: 29.1, h: 7.4, color: '#D6B25E' },
  { x: 63.3, y: 170.9, w: 44.8, h: 7.4, color: '#D6B25E' },
  { x: 55.1, y: 178.3, w: 56, h: 7.4, color: '#D6B25E' },
  { x: 62.7, y: 185.7, w: 44.8, h: 7.4, color: '#D6B25E' },
  { x: 70.4, y: 193.1, w: 29.1, h: 7.4, color: '#D6B25E' },
  { x: 74.9, y: 200.6, w: 13.4, h: 7.4, color: '#D6B25E' },
  { x: 133, y: 156, w: 13.4, h: 7.4, color: '#D6B25E' },
  { x: 126.2, y: 163.4, w: 29.1, h: 7.4, color: '#D6B25E' },
  { x: 119.3, y: 170.9, w: 44.8, h: 7.4, color: '#D6B25E' },
  { x: 111.1, y: 178.3, w: 56, h: 7.4, color: '#D6B25E' },
  { x: 118.7, y: 185.7, w: 44.8, h: 7.4, color: '#D6B25E' },
  { x: 126.4, y: 193.1, w: 29.1, h: 7.4, color: '#D6B25E' },
  { x: 130.9, y: 200.6, w: 13.4, h: 7.4, color: '#D6B25E' },
  { x: 138.3, y: 170.9, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 131.8, y: 178.3, w: 14.6, h: 7.4, color: '#081A14' },
  { x: 137.8, y: 185.7, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 189, y: 156, w: 13.4, h: 7.4, color: '#D6B25E' },
  { x: 182.2, y: 163.4, w: 29.1, h: 7.4, color: '#D6B25E' },
  { x: 175.3, y: 170.9, w: 44.8, h: 7.4, color: '#D6B25E' },
  { x: 167.1, y: 178.3, w: 56, h: 7.4, color: '#D6B25E' },
  { x: 174.7, y: 185.7, w: 44.8, h: 7.4, color: '#D6B25E' },
  { x: 182.4, y: 193.1, w: 29.1, h: 7.4, color: '#D6B25E' },
  { x: 186.9, y: 200.6, w: 13.4, h: 7.4, color: '#D6B25E' },
  { x: 245, y: 156, w: 13.4, h: 7.4, color: '#8FCFB4' },
  { x: 238.2, y: 163.4, w: 29.1, h: 7.4, color: '#8FCFB4' },
  { x: 231.3, y: 170.9, w: 44.8, h: 7.4, color: '#8FCFB4' },
  { x: 223.1, y: 178.3, w: 56, h: 7.4, color: '#8FCFB4' },
  { x: 230.7, y: 185.7, w: 44.8, h: 7.4, color: '#8FCFB4' },
  { x: 238.4, y: 193.1, w: 29.1, h: 7.4, color: '#8FCFB4' },
  { x: 242.9, y: 200.6, w: 13.4, h: 7.4, color: '#8FCFB4' },
  { x: 75.7, y: 208, w: 13.4, h: 7.4, color: '#D6B25E' },
  { x: 70.6, y: 215.4, w: 29.1, h: 7.4, color: '#D6B25E' },
  { x: 63.2, y: 222.9, w: 44.8, h: 7.4, color: '#D6B25E' },
  { x: 56.7, y: 230.3, w: 56, h: 7.4, color: '#D6B25E' },
  { x: 59.7, y: 237.7, w: 44.8, h: 7.4, color: '#D6B25E' },
  { x: 71.7, y: 245.1, w: 29.1, h: 7.4, color: '#D6B25E' },
  { x: 79.6, y: 252.6, w: 13.4, h: 7.4, color: '#D6B25E' },
  { x: 82.2, y: 222.9, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 77.4, y: 230.3, w: 14.6, h: 7.4, color: '#081A14' },
  { x: 78.8, y: 237.7, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 131.7, y: 208, w: 13.4, h: 7.4, color: '#D6B25E' },
  { x: 126.6, y: 215.4, w: 29.1, h: 7.4, color: '#D6B25E' },
  { x: 119.2, y: 222.9, w: 44.8, h: 7.4, color: '#D6B25E' },
  { x: 112.7, y: 230.3, w: 56, h: 7.4, color: '#D6B25E' },
  { x: 115.7, y: 237.7, w: 44.8, h: 7.4, color: '#D6B25E' },
  { x: 127.7, y: 245.1, w: 29.1, h: 7.4, color: '#D6B25E' },
  { x: 135.6, y: 252.6, w: 13.4, h: 7.4, color: '#D6B25E' },
  { x: 187.7, y: 208, w: 13.4, h: 7.4, color: '#D6B25E' },
  { x: 182.6, y: 215.4, w: 29.1, h: 7.4, color: '#D6B25E' },
  { x: 175.2, y: 222.9, w: 44.8, h: 7.4, color: '#D6B25E' },
  { x: 168.7, y: 230.3, w: 56, h: 7.4, color: '#D6B25E' },
  { x: 171.7, y: 237.7, w: 44.8, h: 7.4, color: '#D6B25E' },
  { x: 183.7, y: 245.1, w: 29.1, h: 7.4, color: '#D6B25E' },
  { x: 191.6, y: 252.6, w: 13.4, h: 7.4, color: '#D6B25E' },
  { x: 194.2, y: 222.9, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 189.4, y: 230.3, w: 14.6, h: 7.4, color: '#081A14' },
  { x: 190.8, y: 237.7, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 23.4, y: 260, w: 13.4, h: 7.4, color: '#FCFBF8' },
  { x: 11.7, y: 267.4, w: 29.1, h: 7.4, color: '#FCFBF8' },
  { x: 4, y: 274.9, w: 44.8, h: 7.4, color: '#FCFBF8' },
  { x: -0.4, y: 282.3, w: 56, h: 7.4, color: '#FCFBF8' },
  { x: 3.5, y: 289.7, w: 44.8, h: 7.4, color: '#FCFBF8' },
  { x: 15.6, y: 297.1, w: 29.1, h: 7.4, color: '#FCFBF8' },
  { x: 23.7, y: 304.6, w: 13.4, h: 7.4, color: '#FCFBF8' },
  { x: 23, y: 274.9, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 20.3, y: 282.3, w: 14.6, h: 7.4, color: '#081A14' },
  { x: 22.5, y: 289.7, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 135.4, y: 260, w: 13.4, h: 7.4, color: '#E87042' },
  { x: 123.7, y: 267.4, w: 29.1, h: 7.4, color: '#E87042' },
  { x: 116, y: 274.9, w: 44.8, h: 7.4, color: '#E87042' },
  { x: 111.6, y: 282.3, w: 56, h: 7.4, color: '#E87042' },
  { x: 115.5, y: 289.7, w: 44.8, h: 7.4, color: '#E87042' },
  { x: 127.6, y: 297.1, w: 29.1, h: 7.4, color: '#E87042' },
  { x: 135.7, y: 304.6, w: 13.4, h: 7.4, color: '#E87042' },
  { x: 247.4, y: 260, w: 13.4, h: 7.4, color: '#FCFBF8' },
  { x: 235.7, y: 267.4, w: 29.1, h: 7.4, color: '#FCFBF8' },
  { x: 228, y: 274.9, w: 44.8, h: 7.4, color: '#FCFBF8' },
  { x: 223.6, y: 282.3, w: 56, h: 7.4, color: '#FCFBF8' },
  { x: 227.5, y: 289.7, w: 44.8, h: 7.4, color: '#FCFBF8' },
  { x: 239.6, y: 297.1, w: 29.1, h: 7.4, color: '#FCFBF8' },
  { x: 247.7, y: 304.6, w: 13.4, h: 7.4, color: '#FCFBF8' },
  { x: 247, y: 274.9, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 244.3, y: 282.3, w: 14.6, h: 7.4, color: '#081A14' },
  { x: 246.5, y: 289.7, w: 6.7, h: 7.4, color: '#081A14' },
  { x: 21.3, y: 312, w: 13.4, h: 7.4, color: '#C25E38' },
  { x: 13.8, y: 319.4, w: 29.1, h: 7.4, color: '#C25E38' },
  { x: 3.7, y: 326.9, w: 44.8, h: 7.4, color: '#C25E38' },
  { x: -0.5, y: 334.3, w: 56, h: 7.4, color: '#C25E38' },
  { x: 3.3, y: 341.7, w: 44.8, h: 7.4, color: '#C25E38' },
  { x: 13.4, y: 349.1, w: 29.1, h: 7.4, color: '#C25E38' },
  { x: 22, y: 356.6, w: 13.4, h: 7.4, color: '#C25E38' },
  { x: 77.3, y: 312, w: 13.4, h: 7.4, color: '#8FCFB4' },
  { x: 69.8, y: 319.4, w: 29.1, h: 7.4, color: '#8FCFB4' },
  { x: 59.7, y: 326.9, w: 44.8, h: 7.4, color: '#8FCFB4' },
  { x: 55.5, y: 334.3, w: 56, h: 7.4, color: '#8FCFB4' },
  { x: 59.3, y: 341.7, w: 44.8, h: 7.4, color: '#8FCFB4' },
  { x: 69.4, y: 349.1, w: 29.1, h: 7.4, color: '#8FCFB4' },
  { x: 78, y: 356.6, w: 13.4, h: 7.4, color: '#8FCFB4' },
  { x: 133.3, y: 312, w: 13.4, h: 7.4, color: '#FCFBF8' },
  { x: 125.8, y: 319.4, w: 29.1, h: 7.4, color: '#FCFBF8' },
  { x: 115.7, y: 326.9, w: 44.8, h: 7.4, color: '#FCFBF8' },
  { x: 111.5, y: 334.3, w: 56, h: 7.4, color: '#FCFBF8' },
  { x: 115.3, y: 341.7, w: 44.8, h: 7.4, color: '#FCFBF8' },
  { x: 125.4, y: 349.1, w: 29.1, h: 7.4, color: '#FCFBF8' },
  { x: 134, y: 356.6, w: 13.4, h: 7.4, color: '#FCFBF8' },
  { x: 189.3, y: 312, w: 13.4, h: 7.4, color: '#8FCFB4' },
  { x: 181.8, y: 319.4, w: 29.1, h: 7.4, color: '#8FCFB4' },
  { x: 171.7, y: 326.9, w: 44.8, h: 7.4, color: '#8FCFB4' },
  { x: 167.5, y: 334.3, w: 56, h: 7.4, color: '#8FCFB4' },
  { x: 171.3, y: 341.7, w: 44.8, h: 7.4, color: '#8FCFB4' },
  { x: 181.4, y: 349.1, w: 29.1, h: 7.4, color: '#8FCFB4' },
  { x: 190, y: 356.6, w: 13.4, h: 7.4, color: '#8FCFB4' },
  { x: 245.3, y: 312, w: 13.4, h: 7.4, color: '#C25E38' },
  { x: 237.8, y: 319.4, w: 29.1, h: 7.4, color: '#C25E38' },
  { x: 227.7, y: 326.9, w: 44.8, h: 7.4, color: '#C25E38' },
  { x: 223.5, y: 334.3, w: 56, h: 7.4, color: '#C25E38' },
  { x: 227.3, y: 341.7, w: 44.8, h: 7.4, color: '#C25E38' },
  { x: 237.4, y: 349.1, w: 29.1, h: 7.4, color: '#C25E38' },
  { x: 246, y: 356.6, w: 13.4, h: 7.4, color: '#C25E38' },
];
