import { formatDate, formatDateTime, formatRelativeUpdate, formatTime, parseIstInput, toIstInput } from './time';

describe('IST display', () => {
  const instant = '2026-12-18T03:30:00Z'; // 09:00 IST

  it('formats in Asia/Kolkata regardless of device zone', () => {
    expect(formatTime(instant)).toBe('09:00');
    expect(formatDate(instant)).toBe('Fri, 18 Dec');
    expect(formatDateTime(instant)).toBe('Fri, 18 Dec · 09:00 IST');
  });

  it('parses organiser input as IST and stores UTC', () => {
    expect(parseIstInput('2026-12-17 19:30')).toBe('2026-12-17T14:00:00.000Z');
    expect(parseIstInput('2026-02-30 10:00')).toBeNull();
    expect(parseIstInput('tomorrow')).toBeNull();
    for (const sep of [' ', 'T', ';', '#', ' · ', ', ', '|', ' @ ', '']) {
      expect(parseIstInput(`2026-12-17${sep}19:30`)).toBe('2026-12-17T14:00:00.000Z');
    }
    expect(parseIstInput('2026-12-17 7:05')).toBe('2026-12-17T01:35:00.000Z');
    expect(toIstInput('2026-12-17T14:00:00.000Z')).toBe('2026-12-17 19:30');
  });

  it('describes freshness', () => {
    const now = Date.parse('2026-12-18T05:00:00Z');
    expect(formatRelativeUpdate(now - 5 * 60_000, now)).toContain('5 min ago');
    expect(formatRelativeUpdate(now, now)).toContain('just now');
  });
});
