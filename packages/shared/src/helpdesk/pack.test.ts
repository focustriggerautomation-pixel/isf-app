/**
 * Reader side of the Help Desk pack contract (HDP-06 sections 4 to 7): what the Help Desk loader
 * accepts and refuses. The builder side is tested in functions/test/helpdesk-content.test.ts.
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIENCE_OF_ROLE,
  HELPDESK_TEMPLATE_KEYS,
  WHATSAPP_TEMPLATE_KEYS,
  packBody,
  packEnvelope,
  packPath,
  packRuleViolations,
  packSigningInput,
  searchTokens,
  type PackBody,
} from './pack';
import { ROLES } from '../constants';

const body = (): PackBody => ({
  event: {
    id: 'startup-jathara-2026',
    name: 'ISF Startup Jathara 2026',
    edition: null,
    organiser: 'ISF',
    host: 'GIET University',
    timezone: 'Asia/Kolkata',
    startDate: '2026-12-17',
    endDate: '2026-12-20',
    status: 'published',
    languages: ['en'],
    defaultLanguage: 'en',
    websiteUrl: 'https://www.startupjathara.com/',
    registrationUrl: null,
  },
  branding: { displayName: 'AI Help Desk', greeting: {}, disclosure: {} },
  contacts: {
    support: [{ label: 'Helpdesk', phone: '+91 90000 00000', email: null, hours: null, languages: ['en'] }],
    safetyRoute: { en: 'Find the nearest volunteer.' },
    emergencyGuidance: { en: 'Call 112.' },
  },
  answers: [
    {
      answerId: 'faq_venue',
      intent: 'faq.venue',
      audience: ['public'],
      category: null,
      questions: { en: ['Where is the event?'] },
      answer: { en: 'At GIET University.' },
      sourceRef: 'faq:venue',
      status: 'confirmed',
      timeSensitive: false,
      updatedAt: '2026-11-07T10:00:00.000Z',
      validUntil: null,
      requiresLookup: null,
      ownerRole: null,
    },
  ],
  content: [],
  schedule: [],
  venues: [],
  announcements: [],
  quickPrompts: [],
  synonyms: [],
  templates: {},
  handover: { helpRequests: { app: false, website: false, whatsapp: false } },
  features: {
    websiteEnabled: false,
    whatsappEnabled: false,
    personalLookupsApp: false,
    personalLookupsWhatsApp: false,
    helpRequestsEnabled: false,
    aiStepEnabled: false,
    languages: ['en'],
  },
  searchIndex: { version: 1, docs: [{ ref: 'faq_venue', kind: 'answer' }], terms: { venue: [0] } },
  protectedSettings: {},
});

const withAllWording = (b: PackBody): PackBody => ({
  ...b,
  branding: { ...b.branding, greeting: { en: 'Hello.' }, disclosure: { en: 'Automated answers.' } },
  templates: Object.fromEntries(HELPDESK_TEMPLATE_KEYS.map((k) => [k, { en: `Wording for ${k}.` }])),
});

const envelope = (b: PackBody = body()) => ({
  contractVersion: '1.0.0',
  eventId: 'startup-jathara-2026',
  packVersion: 2,
  previousPackVersion: 1,
  builtAt: '2026-11-07T10:00:00.000Z',
  publishedBy: 'role:super_admin',
  contentHash: `sha256:${'a'.repeat(64)}`,
  hmac: `hmac-sha256:${'b'.repeat(64)}`,
  sizeBytes: 100,
  body: b,
});

describe('pack envelope (stage P4)', () => {
  it('accepts a complete pack', () => {
    expect(packEnvelope.safeParse(envelope()).success).toBe(true);
  });

  it('refuses a person’s name as publisher, malformed hashes and missing sections', () => {
    expect(packEnvelope.safeParse({ ...envelope(), publishedBy: 'Asha Rao' }).success).toBe(false);
    expect(packEnvelope.safeParse({ ...envelope(), contentHash: 'sha256:abc' }).success).toBe(false);
    expect(packEnvelope.safeParse({ ...envelope(), hmac: undefined }).success).toBe(false);
    const withoutIndex: Partial<PackBody> = body();
    delete withoutIndex.searchIndex;
    expect(packEnvelope.safeParse(envelope(withoutIndex as PackBody)).success).toBe(false);
  });

  it('refuses drafts, items without an audience and unknown lookups', () => {
    const a = body().answers[0]!;
    const withAnswer = (over: object) => packBody.safeParse({ ...body(), answers: [{ ...a, ...over }] }).success;
    expect(withAnswer({ status: 'draft' })).toBe(false);
    expect(withAnswer({ audience: [] })).toBe(false);
    expect(withAnswer({ audience: ['everyone'] })).toBe(false);
    expect(withAnswer({ requiresLookup: 'registrations.all' })).toBe(false);
    expect(withAnswer({ requiresLookup: 'registration.status', answer: { en: null } })).toBe(true);
  });
});

describe('pack business rules (stage P5)', () => {
  it('flags time-sensitive items without a date and answers without default-language text', () => {
    const b = body();
    b.answers.push({ ...b.answers[0]!, answerId: 'lunch', timeSensitive: true });
    b.answers.push({ ...b.answers[0]!, answerId: 'empty', answer: { hi: 'नमस्ते' } });
    expect(packRuleViolations(b, { production: false })).toEqual([
      'answer lunch: time-sensitive without validUntil',
      'answer empty: no en text',
    ]);
  });

  it('production needs support contacts, the urgent-safety route, emergency guidance and all wording', () => {
    const b = withAllWording(body());
    expect(packRuleViolations(b, { production: true })).toEqual([]);
    b.contacts = { support: [], safetyRoute: {}, emergencyGuidance: {} };
    expect(packRuleViolations(b, { production: false })).toEqual([]);
    expect(packRuleViolations(b, { production: true })).toHaveLength(3);
    const noWording = body();
    expect(packRuleViolations(noWording, { production: false })).toEqual([]);
    // WhatsApp wording is required only when WhatsApp is switched on.
    expect(packRuleViolations(noWording, { production: true })).toHaveLength(
      HELPDESK_TEMPLATE_KEYS.length - WHATSAPP_TEMPLATE_KEYS.length,
    );
    noWording.features.whatsappEnabled = true;
    expect(packRuleViolations(noWording, { production: true })).toHaveLength(HELPDESK_TEMPLATE_KEYS.length);
  });
});

describe('contract helpers', () => {
  it('paths, signing input and tokens are stable', () => {
    expect(packPath('startup-jathara-2026', 7)).toBe('startup-jathara-2026/v7.json');
    expect(packSigningInput('e', 7, 'sha256:x')).toBe('e\n7\nsha256:x');
    expect(searchTokens('Where is LUNCH on Day 2? lunch!')).toEqual(['where', 'is', 'lunch', 'on', 'day']);
  });

  it('every role has a Help Desk audience', () => {
    for (const r of ROLES) expect(AUDIENCE_OF_ROLE[r]).toBeTruthy();
  });
});
