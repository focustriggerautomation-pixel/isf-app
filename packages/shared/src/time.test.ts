import { describe, expect, it } from 'vitest';
import { fromIst, istDateKey, istDayRange, isWithinScheduleWindow, toIstParts } from './time';

describe('IST helpers', () => {
  it('converts UTC to IST wall-clock', () => {
    // 2026-12-18T03:30Z is 09:00 IST
    expect(toIstParts(new Date('2026-12-18T03:30:00Z'))).toMatchObject({
      year: 2026,
      month: 12,
      day: 18,
      hour: 9,
      minute: 0,
    });
  });

  it('crosses the date line correctly', () => {
    // 20:00 UTC on 17 Dec is 01:30 IST on 18 Dec
    expect(istDateKey(new Date('2026-12-17T20:00:00Z'))).toBe('2026-12-18');
  });

  it('round-trips IST wall-clock to UTC', () => {
    expect(fromIst(2026, 12, 17, 19, 30).toISOString()).toBe('2026-12-17T14:00:00.000Z');
  });

  it('builds IST day ranges', () => {
    const { start, end } = istDayRange('2026-12-18');
    expect(start.toISOString()).toBe('2026-12-17T18:30:00.000Z');
    expect(end.toISOString()).toBe('2026-12-18T18:30:00.000Z');
  });

  it('checks the schedule window (17–20 Dec IST)', () => {
    const w = (t: Date) => isWithinScheduleWindow(t, '2026-12-17', '2026-12-20');
    expect(w(fromIst(2026, 12, 17, 0, 0))).toBe(true);
    expect(w(fromIst(2026, 12, 20, 23, 59))).toBe(true);
    expect(w(fromIst(2026, 12, 21, 0, 0))).toBe(false);
    expect(w(fromIst(2026, 12, 16, 23, 59))).toBe(false);
  });
});
