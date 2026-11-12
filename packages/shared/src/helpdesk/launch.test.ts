/**
 * HDP-26: no launch while a mandatory box is open, and the AI boxes are not applicable while the
 * AI step is off (HQ-01). The report that uses this is `scripts/launch-checklist.ts`.
 */
import { describe, expect, it } from 'vitest';
import { aiRows, launchVerdict, ownerActions, UNASSIGNED, type LaunchRow, type LaunchSection } from './launch';

const row = (over: Partial<LaunchRow> & { id: string }): LaunchRow => ({
  item: `Item ${over.id}`,
  done: false,
  note: 'synthetic',
  ...over,
});
const sections = (...rows: LaunchRow[]): LaunchSection[] => [{ id: 'blockers', title: 'Blockers', rows }];

describe('launchVerdict', () => {
  it('is ready only when every mandatory box is ticked', () => {
    expect(launchVerdict(sections(row({ id: 'L-01', done: true }))).launchReady).toBe(true);
    const one = launchVerdict(sections(row({ id: 'L-01', done: true }), row({ id: 'L-02', owner: 'Owner' })));
    expect(one.launchReady).toBe(false);
    expect(one.open.map((r) => r.id)).toEqual(['L-02']);
    expect(one.done).toBe(1);
  });

  it('a not-applicable box never makes it ready, and never blocks it either', () => {
    const naOnly = launchVerdict(sections(row({ id: 'AI-01', na: true, note: 'off' })));
    // Nothing mandatory is open, so an N/A box alone does not stand in the way.
    expect(naOnly).toMatchObject({ launchReady: true, done: 0 });
    expect(naOnly.notApplicable.map((r) => r.id)).toEqual(['AI-01']);
    // ... but it is not counted as progress either.
    const mixed = launchVerdict(sections(row({ id: 'AI-01', na: true, note: 'off' }), row({ id: 'L-02' })));
    expect(mixed).toMatchObject({ launchReady: false, total: 2, done: 0 });
    expect(mixed.open.map((r) => r.id)).toEqual(['L-02']);
  });

  it('a box marked done but still mandatory counts, and one marked both na and done is not counted', () => {
    const v = launchVerdict(sections(row({ id: 'AI-02', na: true, done: true, note: 'off' })));
    expect(v).toMatchObject({ launchReady: true, done: 0 });
  });

  it('every open box reaches the owner register, unassigned ones included', () => {
    const v = sections(
      row({ id: 'L-02', owner: 'Owner' }),
      row({ id: 'L-03', owner: 'Owner' }),
      row({ id: 'N-07', owner: 'Tester' }),
      row({ id: 'N-08' }),
      row({ id: 'L-01', done: true, owner: 'Owner' }),
      row({ id: 'AI-01', na: true, owner: 'Owner', note: 'off' }),
    );
    const register = ownerActions(v);
    expect(register.map((o) => [o.owner, o.rows.map((r) => r.id)])).toEqual([
      ['Owner', ['L-02', 'L-03']],
      ['Tester', ['N-07']],
      [UNASSIGNED, ['N-08']],
    ]);
    expect(register[0]!.rows[0]).toMatchObject({ id: 'L-02', evidence: 'synthetic' });
  });
});

describe('aiRows (HDP-26 section 4)', () => {
  it('are not applicable with a written reason while the AI step is off', () => {
    const rows = aiRows(false, 'scan line AI: disabled');
    expect(rows.map((r) => r.id)).toEqual(['AI-01', 'AI-02', 'AI-03', 'AI-04']);
    expect(rows.every((r) => r.na && /not applicable/i.test(r.note) && /HQ-01/.test(r.note))).toBe(true);
    // Four N/A boxes and nothing else open: the checklist says ready.
    expect(launchVerdict([{ id: 'ai', title: 'AI', rows }]).launchReady).toBe(true);
  });

  it('become mandatory blockers the moment a pack switches the AI step on', () => {
    const rows = aiRows(true, 'scan line AI: switched on in the pack');
    expect(rows.some((r) => r.na)).toBe(false);
    const v = launchVerdict([{ id: 'ai', title: 'AI', rows }]);
    expect(v.launchReady).toBe(false);
    expect(v.open).toHaveLength(4);
    expect(ownerActions([{ id: 'ai', title: 'AI', rows }])).toEqual([
      { owner: 'Owner', rows: rows.map((r) => ({ id: r.id, item: r.item, evidence: r.note })) },
    ]);
  });
});
