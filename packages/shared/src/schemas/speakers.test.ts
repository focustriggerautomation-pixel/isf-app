import { describe, expect, it } from 'vitest';
import { SESSION_KINDS, SESSION_KIND_LABELS, SPEAKER_ROLES, SPEAKER_ROLE_LABELS, FUNCTION_NAMES } from '../constants';
import { saveSpeakerInput, sessionDraftInput, setSessionSpeakersInput, withdrawSpeakerInput } from './content';

const A = '2026-12-18T04:30:00.000Z';
const B = '2026-12-18T05:30:00.000Z';
const base = { title: 'Opening', startAt: A, endAt: B };

describe('session kind and audience', () => {
  it('accepts a draft without the new fields', () => {
    const d = sessionDraftInput.parse(base);
    expect(d.kind).toBeNull();
    expect(d.audienceCategories).toEqual([]);
  });

  it('accepts every website session kind and a registration category', () => {
    for (const kind of SESSION_KINDS) {
      expect(sessionDraftInput.parse({ ...base, kind, audienceCategories: ['investor'] })).toMatchObject({
        kind,
        audienceCategories: ['investor'],
      });
    }
  });

  it('rejects an unknown kind and an unknown audience', () => {
    expect(sessionDraftInput.safeParse({ ...base, kind: 'party' }).success).toBe(false);
    expect(sessionDraftInput.safeParse({ ...base, audienceCategories: ['vip'] }).success).toBe(false);
  });

  it('deduplicates audience categories', () => {
    expect(
      sessionDraftInput.parse({ ...base, audienceCategories: ['investor', 'investor'] }).audienceCategories,
    ).toEqual(['investor']);
  });

  it('labels every kind and role', () => {
    expect(SESSION_KINDS).toEqual([
      'ceremony',
      'roundtable',
      'pitch',
      'breakout',
      'networking',
      'cultural',
      'excursion',
    ]);
    expect(Object.keys(SESSION_KIND_LABELS).sort()).toEqual([...SESSION_KINDS].sort());
    expect(SPEAKER_ROLES).toEqual(['chief_guest', 'keynote', 'moderator', 'panelist', 'speaker']);
    expect(SPEAKER_ROLE_LABELS.panelist).toBe('Panellist');
  });
});

describe('speakers', () => {
  it('defaults a new speaker to draft with no account', () => {
    const s = saveSpeakerInput.parse({ speaker: { id: 'renu-john', name: 'Dr Renu John' } }).speaker;
    expect(s).toMatchObject({ published: false, userId: null, bio: '' });
  });

  it('rejects a speaker without a name', () => {
    expect(saveSpeakerInput.safeParse({ speaker: { id: 'x1', name: ' ' } }).success).toBe(false);
  });

  it('rejects the same speaker twice in one session', () => {
    const s = { speakerId: 'renu-john', role: 'moderator', sortOrder: 0 };
    expect(
      setSessionSpeakersInput.safeParse({ sessionId: 'sj26-fri-1130', speakers: [s, { ...s, role: 'panelist' }] })
        .success,
    ).toBe(false);
  });

  it('rejects an unknown role', () => {
    expect(
      setSessionSpeakersInput.safeParse({
        sessionId: 'sj26-fri-1130',
        speakers: [{ speakerId: 'renu-john', role: 'host', sortOrder: 0 }],
      }).success,
    ).toBe(false);
  });

  it('allows an empty speaker list (clears a session)', () => {
    expect(setSessionSpeakersInput.parse({ sessionId: 'sj26-fri-1130', speakers: [] }).speakers).toEqual([]);
  });

  it('needs a reason to withdraw', () => {
    expect(withdrawSpeakerInput.safeParse({ speakerId: 'renu-john', reason: '' }).success).toBe(false);
  });

  it('names the three new functions', () => {
    expect([FUNCTION_NAMES.saveSpeaker, FUNCTION_NAMES.withdrawSpeaker, FUNCTION_NAMES.setSessionSpeakers]).toEqual([
      'saveSpeaker',
      'withdrawSpeaker',
      'setSessionSpeakers',
    ]);
  });
});
