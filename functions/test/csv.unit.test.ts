import { describe, expect, it } from 'vitest';
import { csvToRecords, parseCsv } from '../src/registrations/csv';
import { hashToken, newPassToken, newReferenceCode } from '../src/registrations/codes';

describe('CSV parsing', () => {
  it('handles quotes, commas, CRLF and BOM', () => {
    const rows = parseCsv('﻿id,name\r\n1,"Rao, Asha"\r\n2,"He said ""hi"""\n');
    expect(rows).toEqual([
      ['id', 'name'],
      ['1', 'Rao, Asha'],
      ['2', 'He said "hi"'],
    ]);
  });

  it('maps header aliases and ignores unknown columns', () => {
    const { records, headerError } = csvToRecords(
      parseCsv('Registration ID,Full Name,Unknown,Pickup Required\nw1,Asha,x,yes\n'),
    );
    expect(headerError).toBeNull();
    expect(records).toEqual([{ sourceRecordId: 'w1', fullName: 'Asha', pickupRequired: true }]);
  });

  it('requires id and name columns', () => {
    expect(csvToRecords(parseCsv('name\nAsha\n')).headerError).toMatch(/sourceRecordId/);
  });

  it('reads a Google Form export as it is, keyed by e-mail', () => {
    const { records, headerError } = csvToRecords(
      parseCsv(
        'Timestamp,Email Address,Your Name,WhatsApp Number,Name of your startup / organisation,I am a\n' +
          '11/10/2026 10:15,Asha@Example.org,Asha Rao,+91 98765-43210 (WhatsApp),Koraput Millets,Startup founder\n' +
          '11/10/2026 10:16,ravi@example.org,Ravi K,call me,,\n',
      ),
    );
    expect(headerError).toBeNull();
    expect(records).toEqual([
      {
        sourceRecordId: 'form:asha@example.org',
        email: 'Asha@Example.org',
        fullName: 'Asha Rao',
        phone: '+919876543210',
        organisation: 'Koraput Millets',
        category: 'Startup founder',
      },
      // A phone answer that is not a number is left out rather than rejecting the person.
      { sourceRecordId: 'form:ravi@example.org', email: 'ravi@example.org', fullName: 'Ravi K' },
    ]);
  });

  it('needs an e-mail column when there is no record ID', () => {
    expect(csvToRecords(parseCsv('Timestamp,Full Name\nx,Asha\n')).headerError).toMatch(/e-mail/);
  });
});

describe('codes', () => {
  it('generates opaque pass tokens and non-sequential reference codes', async () => {
    const t = newPassToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(newReferenceCode()).toMatch(/^ISF26-[0-9A-HJKMNP-TV-Z]{8}$/);
    expect(new Set(Array.from({ length: 200 }, newReferenceCode)).size).toBe(200);
  });
});
