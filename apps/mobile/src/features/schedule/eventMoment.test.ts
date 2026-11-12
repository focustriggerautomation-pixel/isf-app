import { eventMoment, nextSession } from './eventMoment';
import type { SessionModel } from './models';

const info = { name: 'ISF Startup Jathara 2026', startDate: '2026-12-17', endDate: '2026-12-20' };
const ist = (iso: string) => Date.parse(`${iso}+05:30`);

describe('eventMoment (the hero eyebrow)', () => {
  it('counts down before the event, with the dates', () => {
    const m = eventMoment(info, ist('2026-12-08T09:00:00'));
    expect(m.phase).toBe('before');
    expect(m.daysToGo).toBe(9);
    expect(m.eyebrow).toBe('9 days to go · 17 to 20 December');
  });

  it('says tomorrow the day before', () => {
    expect(eventMoment(info, ist('2026-12-16T22:00:00')).eyebrow).toBe('Tomorrow · 17 to 20 December');
  });

  it('numbers the event days', () => {
    const m = eventMoment(info, ist('2026-12-18T08:56:00'));
    expect(m.phase).toBe('during');
    expect(m.day).toBe(2);
    expect(m.totalDays).toBe(4);
    expect(m.eyebrow).toBe('Day 2 of 4 · Friday 18 December');
  });

  it('uses the IST date, not the device date (late evening UTC is the next day in India)', () => {
    expect(eventMoment(info, Date.parse('2026-12-16T19:00:00Z')).day).toBe(1);
  });

  it('names the event once it is over, and stays quiet without dates', () => {
    expect(eventMoment(info, ist('2026-12-22T10:00:00')).eyebrow).toBe('ISF Startup Jathara 2026');
    expect(eventMoment({ name: 'x', startDate: '', endDate: '' }, Date.now()).eyebrow).toBeNull();
  });

  it('spans two months', () => {
    expect(
      eventMoment({ name: 'x', startDate: '2026-11-30', endDate: '2026-12-02' }, ist('2026-11-20T10:00:00')).eyebrow,
    ).toBe('10 days to go · 30 November to 2 December');
  });
});

const session = (id: string, start: string, end: string): SessionModel => ({
  id,
  title: id,
  description: '',
  startAt: new Date(ist(start)).toISOString(),
  endAt: new Date(ist(end)).toISOString(),
  timeConfirmed: true,
  venueId: null,
  venueName: null,
  track: null,
  isTentative: false,
  version: 1,
  updatedAt: null,
  kind: null,
  audienceCategories: [],
  speakers: [],
});

describe('nextSession', () => {
  const list = [
    session('opening', '2026-12-18T09:00:00', '2026-12-18T09:45:00'),
    session('dinner', '2026-12-18T19:30:00', '2026-12-18T21:00:00'),
  ];

  it('returns the session on now, then the next one', () => {
    expect(nextSession(list, ist('2026-12-18T09:10:00'))?.session.id).toBe('opening');
    expect(nextSession(list, ist('2026-12-18T09:10:00'))?.when).toBe('now');
    expect(nextSession(list, ist('2026-12-18T12:00:00'))?.session.id).toBe('dinner');
  });

  it('calls an evening session later the same day "tonight"', () => {
    expect(nextSession(list, ist('2026-12-18T12:00:00'))?.when).toBe('tonight');
  });

  it('returns nothing after the last session', () => {
    expect(nextSession(list, ist('2026-12-18T22:00:00'))).toBeNull();
  });
});
