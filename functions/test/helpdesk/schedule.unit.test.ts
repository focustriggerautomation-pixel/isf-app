/**
 * S7 schedule (owner decision 24 Nov 2026): when no published answer or article matches, "when /
 * where is X" is answered from the pack's published schedule. Synthetic sessions shaped like the
 * final agenda; the pack has no FAQs, as on the live project when this was added.
 */
import type { PackBody } from '@isf/shared/src/helpdesk/pack';
import { describe, expect, it } from 'vitest';
import { handle } from '../../src/helpdesk/engine/pipeline';
import { answer, ask, body, engine, loaded, MemoryPorts } from './fixtures';

type Slot = PackBody['schedule'][number];
const slot = (
  id: string,
  day: number,
  start: string,
  end: string,
  title: string,
  venue: string | null,
  description = '',
): Slot => ({
  id,
  title,
  description,
  startAt: `2026-12-${day}T${start}:00+05:30`,
  endAt: `2026-12-${day}T${end}:00+05:30`,
  timeConfirmed: true,
  isTentative: false,
  venueId: venue ? venue.toLowerCase().replace(/\W+/g, '-') : null,
  venueName: venue,
  track: null,
});

const SCHEDULE: Slot[] = [
  slot('b17', 17, '07:30', '08:30', 'Breakfast', null),
  slot(
    'demo',
    17,
    '14:00',
    '17:30',
    '3rd Cohort Demo Day - Startup Pitching and Evaluation',
    'CSE Building',
    'Domain pitching, 02:30 PM - 05:30 PM:\n1. Agritech & Food Safety - CSE Lab 1\n2. Defence, Aerospace & Deep Tech - CSE Lab 2',
  ),
  slot(
    'ceremony',
    17,
    '18:00',
    '20:00',
    'Inaugural Ceremony and Award Distribution',
    'Mega Audi',
    'ISF Annual Awards and Junicorn Awards.',
  ),
  slot('cxo', 17, '20:30', '22:30', 'CXO Dinner', 'Swimming Pool Area', 'From 08:30 PM onwards.'),
  slot('b18', 18, '08:00', '09:00', 'Networking Breakfast', 'Swimming Pool Area'),
  slot('rt1', 18, '10:45', '12:00', 'Roundtable 1: Life Sciences', 'Mega Audi'),
  slot('l18', 18, '13:15', '14:30', 'Lunch Break', 'Swimming Pool Area'),
  slot('rt3', 18, '14:30', '15:45', 'Roundtable 3: Global Investors and GCC Connects', 'Mega Audi'),
  slot('d18', 18, '20:00', '22:30', 'Dinner', 'Swimming Pool Area', 'From 08:00 PM onwards.'),
  slot('trek', 19, '10:00', '16:00', 'Forest Tracking Experience', 'Forest'),
  slot('l19', 19, '14:00', '15:00', 'Lunch', 'Forest'),
  slot('d19', 19, '20:00', '22:30', 'Dinner', 'Swimming Pool Area', 'From 08:00 PM onwards.'),
];

// No published FAQs or articles: only the schedule can answer.
const scheduleOnly = (over: Partial<PackBody> = {}) => body({ answers: [], content: [], schedule: SCHEDULE, ...over });

const run = async (text: string, b = scheduleOnly(), ports = new MemoryPorts()) => {
  const e = engine(await loaded(b), ports);
  const reply = await handle(ask(text), e.deps);
  await e.counters.flush();
  return { reply, ports };
};

describe('L2 schedule (S7)', () => {
  it('answers "when is the dinner?" with every dinner, in time order, with day, time and venue', async () => {
    const { reply, ports } = await run('When is the dinner?');
    expect(reply).toMatchObject({ outcome: 'answer', level: 'L2', answerId: null });
    expect(reply.text.split('\n')).toEqual([
      'CXO Dinner: Thu 17 Dec, 8:30 PM – 10:30 PM, Swimming Pool Area',
      'Dinner: Fri 18 Dec, 8:00 PM – 10:30 PM, Swimming Pool Area',
      'Dinner: Sat 19 Dec, 8:00 PM – 10:30 PM, Swimming Pool Area',
    ]);
    // Schedule answers say how current they are (G-OUT-03).
    expect(reply.source).toMatchObject({ ref: 'schedule', kind: 'content', asOf: expect.any(String) });
    // An answered question is not a failure, even though there are no FAQs yet.
    expect(ports.failureRows).toEqual([]);
  });

  it('narrows to the best match and adds its details when there is only one', async () => {
    const { reply } = await run('where is the CXO dinner');
    expect(reply.text).toBe('CXO Dinner: Thu 17 Dec, 8:30 PM – 10:30 PM, Swimming Pool Area\nFrom 08:30 PM onwards.');
    const roundtable = await run('what time is roundtable 3');
    expect(roundtable.reply.text).toBe(
      'Roundtable 3: Global Investors and GCC Connects: Fri 18 Dec, 2:30 PM – 3:45 PM, Mega Audi',
    );
  });

  it('finds words in the details too, so a domain finds its Demo Day room', async () => {
    const { reply } = await run('where is the agritech demo day');
    expect(reply.text).toContain(
      '3rd Cohort Demo Day - Startup Pitching and Evaluation: Thu 17 Dec, 2:00 PM – 5:30 PM',
    );
    expect(reply.text).toContain('1. Agritech & Food Safety - CSE Lab 1');
  });

  it('understands a day: "day 2", a date or a weekday', async () => {
    const day2 = [
      'Networking Breakfast: Fri 18 Dec, 8:00 AM – 9:00 AM, Swimming Pool Area',
      'Roundtable 1: Life Sciences: Fri 18 Dec, 10:45 AM – 12:00 PM, Mega Audi',
      'Lunch Break: Fri 18 Dec, 1:15 PM – 2:30 PM, Swimming Pool Area',
      'Roundtable 3: Global Investors and GCC Connects: Fri 18 Dec, 2:30 PM – 3:45 PM, Mega Audi',
      'Dinner: Fri 18 Dec, 8:00 PM – 10:30 PM, Swimming Pool Area',
    ].join('\n');
    for (const q of ["What's on day 2?", 'What is happening on 18 December?', 'friday schedule']) {
      expect((await run(q)).reply.text).toBe(day2);
    }
    expect((await run('when is lunch on day 3')).reply.text).toBe('Lunch: Sat 19 Dec, 2:00 PM – 3:00 PM, Forest');
  });

  it('never finds a word inside another one: "breakfast" is not a "break"', async () => {
    const withBreaks = scheduleOnly({
      schedule: [...SCHEDULE, slot('coffee', 18, '10:30', '10:45', 'Araku Coffee Networking Break', null)],
    });
    expect((await run('when is breakfast', withBreaks)).reply.text).toBe(
      [
        'Breakfast: Thu 17 Dec, 7:30 AM – 8:30 AM',
        'Networking Breakfast: Fri 18 Dec, 8:00 AM – 9:00 AM, Swimming Pool Area',
      ].join('\n'),
    );
    expect((await run('when is the coffee break', withBreaks)).reply.text).toBe(
      'Araku Coffee Networking Break: Fri 18 Dec, 10:30 AM – 10:45 AM',
    );
  });

  it('"today" outside the event days lists every match with its date', async () => {
    // The tests run before the event, so today is not one of its days.
    const { reply } = await run('When is dinner today?');
    expect(reply.text.split('\n')).toHaveLength(3);
  });

  it('a published FAQ still comes first (predefined answers first)', async () => {
    const lunch = answer({ answerId: 'lunch', q: ['When is lunch?'], a: 'Lunch times are on the Schedule tab.' });
    const { reply } = await run('When is lunch?', scheduleOnly({ answers: [lunch] }));
    expect(reply).toMatchObject({ outcome: 'answer', answerId: 'lunch', level: 'L1' });
  });

  it('says it does not know when nothing in the schedule matches', async () => {
    const { reply } = await run('Is there car parking?');
    expect(reply.outcome).toBe('not_found');
  });

  it('is not used in "predefined answers only" mode', async () => {
    const ports = new MemoryPorts();
    ports.mode = 'predefined_only';
    const { reply } = await run('When is the dinner?', scheduleOnly(), ports);
    expect(reply.outcome).toBe('not_found');
  });

  it('lists at most eight sessions and says how many more there are', async () => {
    const many = Array.from({ length: 11 }, (_, i) =>
      slot(
        `s${i}`,
        18,
        `${String(8 + i).padStart(2, '0')}:00`,
        `${String(8 + i).padStart(2, '0')}:30`,
        `Talk ${i + 1}`,
        'Mega Audi',
      ),
    );
    const { reply } = await run('what is on day 2', scheduleOnly({ schedule: many }));
    const lines = reply.text.split('\n');
    expect(lines).toHaveLength(9);
    expect(lines[8]).toBe('…and 3 more on the Schedule tab.');
  });
});
