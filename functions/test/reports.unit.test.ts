import { describe, expect, it } from 'vitest';
import { csvCell, istStamp, toCsv } from '../src/reports/csv';

describe('CSV safety', () => {
  it('neutralises spreadsheet formulas and quotes separators', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+91 98')).toBe("'+91 98");
    expect(csvCell('@user')).toBe("'@user");
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell(null)).toBe('');
    expect(toCsv(['A'], [['x']])).toBe('﻿A\r\nx\r\n');
  });
});

describe('istStamp', () => {
  it('shows instants in IST and blanks missing values', () => {
    expect(istStamp('2026-12-18T04:30:00Z')).toBe('2026-12-18 10:00 IST');
    expect(istStamp(new Date('2026-12-17T18:45:00Z'))).toBe('2026-12-18 00:15 IST');
    expect(istStamp(null)).toBe('');
    expect(istStamp('not a date')).toBe('');
  });
});
