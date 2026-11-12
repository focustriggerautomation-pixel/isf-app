import { COMPACT_SKY, TALL_SKY, buildCloth, daySelvedge, hhmm, istHour, scene, skyAt, weaveStrip } from './scene';

describe('skyAt (the canvas keyframes)', () => {
  it('returns a keyframe exactly at its hour', () => {
    const noon = skyAt(12.5);
    expect(noon.ground).toBe('rgb(17,51,38)'); // #113326
    expect(noon.sun).toBe('rgb(214,178,94)'); // #D6B25E
    expect(noon.stars).toBe(0);
  });

  it('blends between neighbouring keyframes', () => {
    const between = skyAt((8.6 + 12.5) / 2);
    expect(between.glowAlpha).toBeCloseTo((0.36 + 0.22) / 2, 5);
  });

  it('clamps outside 04:30 to 24:00 (night)', () => {
    expect(skyAt(1)).toEqual(skyAt(4.5));
    expect(skyAt(30)).toEqual(skyAt(24));
    expect(skyAt(23).stars).toBe(1);
    expect(skyAt(23).lamp).toBe(1);
  });
});

describe('buildCloth (static hills, tents and bunting)', () => {
  it('is deterministic for a seed', () => {
    expect(buildCloth('visitor-home', TALL_SKY)).toEqual(buildCloth('visitor-home', TALL_SKY));
  });

  it('differs between seeds', () => {
    expect(buildCloth('visitor-home', TALL_SKY).hills).not.toEqual(buildCloth('desk-home', TALL_SKY).hills);
  });

  it('weaves every tent as a half diamond plus two base wefts, with a lamp and a flag', () => {
    const cloth = buildCloth('visitor-home', TALL_SKY);
    const expected = TALL_SKY.tents.reduce((n, t) => n + t.n + 2, 0);
    expect(cloth.tents).toHaveLength(expected);
    expect(cloth.tents.filter((b) => b.kind === 'peak')).toHaveLength(TALL_SKY.tents.length);
    expect(cloth.lamps).toHaveLength(TALL_SKY.tents.length);
    expect(cloth.flags).toHaveLength(TALL_SKY.tents.length);
  });

  it('hangs one pennant per bunting point and scatters 22 stars', () => {
    const cloth = buildCloth('lead-home', COMPACT_SKY);
    expect(cloth.bunting).toHaveLength(COMPACT_SKY.bunting.n + 1);
    expect(cloth.stars).toHaveLength(22);
  });

  it('keeps every hill weft on the 4-point grid, inside the hero', () => {
    const cloth = buildCloth('visitor-home', TALL_SKY);
    expect(cloth.hills.length).toBeGreaterThan(40);
    for (const b of cloth.hills) {
      expect(b.y % 4).toBe(0);
      expect(b.y).toBeLessThan(TALL_SKY.h);
      expect([0, 1, 2]).toContain(b.layer);
    }
  });
});

describe('scene (one moment of the day)', () => {
  const cloth = buildCloth('visitor-home', TALL_SKY);

  it('rises at the left end of the arc at 06:00 and sets at the right at 22:00', () => {
    expect(scene(6, TALL_SKY, cloth).sun).toEqual({ x: TALL_SKY.x0, y: TALL_SKY.arcY });
    const set = scene(22, TALL_SKY, cloth).sun;
    expect(set.x).toBe(TALL_SKY.x1);
    expect(set.y).toBeCloseTo(TALL_SKY.arcY, 1);
  });

  it('peaks at 14:00, the middle of the arc', () => {
    const { sun } = scene(14, TALL_SKY, cloth);
    expect(sun.x).toBeCloseTo((TALL_SKY.x0 + TALL_SKY.x1) / 2, 1);
    expect(sun.y).toBeCloseTo(TALL_SKY.arcY - TALL_SKY.amp, 1);
  });

  it('sinks below the horizon outside the day', () => {
    expect(scene(5.5, TALL_SKY, cloth).sun.y).toBeGreaterThan(TALL_SKY.arcY);
    expect(scene(22.5, TALL_SKY, cloth).sun.y).toBeGreaterThan(TALL_SKY.arcY);
  });

  it('stitches the arc in gold up to the sun and in faint ivory after it', () => {
    const { stitches } = scene(14, TALL_SKY, cloth);
    expect(stitches).toHaveLength(TALL_SKY.stitches + 1);
    const done = stitches.filter((s) => s.done);
    expect(done.length).toBe(Math.floor(TALL_SKY.stitches / 2) + 1);
    expect(stitches[0]!.done).toBe(true);
    expect(stitches[stitches.length - 1]!.done).toBe(false);
  });

  it('weaves the sun from 3-point rows that alternate two colours', () => {
    const { sunRows } = scene(12.5, TALL_SKY, cloth);
    expect(sunRows.length).toBe(11);
    expect(new Set(sunRows.map((r) => r.color)).size).toBe(2);
  });

  it('hides the rays and lights the stars at night', () => {
    const night = scene(21.5, TALL_SKY, cloth);
    expect(night.rayOpacity).toBe(0);
    expect(night.starOpacity).toBe(1);
    expect(scene(12.5, TALL_SKY, cloth).rayOpacity).toBe(1);
  });
});

describe('weaveStrip (counts woven to scale)', () => {
  it('splits the width between segments in proportion, three wefts deep', () => {
    const bars = weaveStrip(
      [
        { n: 3, color: 'a' },
        { n: 1, color: 'b' },
      ],
      320,
      3,
      'key',
    );
    expect(bars).toHaveLength(6);
    const firstRow = bars.filter((b) => b.y === 0);
    expect(firstRow[0]!.w).toBeGreaterThan(firstRow[1]!.w * 2);
  });

  it('skips empty segments and returns nothing for a zero total', () => {
    expect(weaveStrip([{ n: 0, color: 'a' }], 100, 3, 'k')).toEqual([]);
    expect(
      weaveStrip(
        [
          { n: 0, color: 'a' },
          { n: 2, color: 'b' },
        ],
        100,
        3,
        'k',
      ).every((b) => b.color === 'b'),
    ).toBe(true);
  });

  it('is deterministic for a key', () => {
    const segs = [{ n: 6, color: 'x' }];
    expect(weaveStrip(segs, 200, 3, 'k')).toEqual(weaveStrip(segs, 200, 3, 'k'));
  });
});

describe('time helpers', () => {
  it('formats fractional hours as 24-hour clock text', () => {
    expect(hhmm(8.5)).toBe('08:30');
    expect(hhmm(14.6)).toBe('14:36');
    expect(hhmm(0)).toBe('00:00');
  });

  it('reads the hour in IST whatever the device time zone', () => {
    expect(istHour(new Date('2026-12-17T03:30:00Z'))).toBe(9);
    expect(istHour(new Date('2026-12-17T20:00:00Z'))).toBeCloseTo(1.5, 5);
  });
});

describe('daySelvedge', () => {
  const pal = ['#E87042', '#D6B25E', '#FCFBF8'];

  it('is deterministic for a day and mirrored about the centre', () => {
    const bars = daySelvedge('2026-12-18', pal);
    expect(bars).toEqual(daySelvedge('2026-12-18', pal));
    for (let i = 0; i < bars.length; i += 2) {
      const [left, right] = [bars[i]!, bars[i + 1]!];
      expect(left.w).toBe(right.w);
      expect(left.color).toBe(right.color);
      expect(left.x + left.w).toBeCloseTo(390 - right.x, 0);
    }
  });

  it('weaves five rows from the palette only', () => {
    const bars = daySelvedge('2026-12-19', pal);
    expect(new Set(bars.map((b) => b.y))).toEqual(new Set([0, 5, 10, 15, 20]));
    expect(bars.every((b) => pal.includes(b.color))).toBe(true);
  });
});
