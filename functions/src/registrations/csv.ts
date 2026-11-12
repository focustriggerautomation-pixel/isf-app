/**
 * Minimal RFC 4180 CSV parser (quoted fields, escaped quotes, CRLF/LF, BOM).
 * Imports are small (≤ 2 MB), so a dependency-free parser keeps the trusted
 * layer lean.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/** Accepted header spellings → import field. */
const HEADER_ALIASES: Record<string, string> = {
  sourcerecordid: 'sourceRecordId',
  source_record_id: 'sourceRecordId',
  registrationid: 'sourceRecordId',
  registration_id: 'sourceRecordId',
  id: 'sourceRecordId',
  fullname: 'fullName',
  full_name: 'fullName',
  name: 'fullName',
  email: 'email',
  e_mail: 'email',
  phone: 'phone',
  mobile: 'phone',
  organisation: 'organisation',
  organization: 'organisation',
  college: 'organisation',
  company: 'organisation',
  category: 'category',
  type: 'category',
  status: 'status',
  sourceupdatedat: 'sourceUpdatedAt',
  updated_at: 'sourceUpdatedAt',
  updatedat: 'sourceUpdatedAt',
  arrivalmode: 'arrivalMode',
  arrival_mode: 'arrivalMode',
  arrivalexpectedat: 'arrivalExpectedAt',
  arrival_expected_at: 'arrivalExpectedAt',
  pickuprequired: 'pickupRequired',
  pickup_required: 'pickupRequired',
  accessibilityneeds: 'accessibilityNeeds',
  accessibility_needs: 'accessibilityNeeds',
};

const normalizeHeader = (h: string) =>
  h
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

/**
 * Google Form exports name their columns after the form's questions ("Email Address",
 * "Phone Number", "College / Organisation"…). Columns no alias names are matched by what
 * they ask for, in this order, each field taken by the first column that asks for it.
 */
const QUESTION_FIELDS: [RegExp, string][] = [
  [/e_?mail/, 'email'],
  [/phone|mobile|whatsapp|contact_n(o|umber)/, 'phone'],
  [/organi[sz]ation|company|college|institut|university|startup|firm|team_name/, 'organisation'],
  [/category|registering_as|participant_type|attendee_type|registration_type|i_am_a|you_are_a/, 'category'],
  [/(^|_)name($|_)|full_?name/, 'fullName'],
];

function fieldsFor(header: string[]): (string | null)[] {
  const fields: (string | null)[] = header.map((h) => {
    const n = normalizeHeader(h);
    return HEADER_ALIASES[n] ?? HEADER_ALIASES[n.replace(/_/g, '')] ?? null;
  });
  header.forEach((h, i) => {
    if (fields[i]) return;
    const n = normalizeHeader(h);
    const hit = QUESTION_FIELDS.find(([re, field]) => re.test(n) && !fields.includes(field));
    if (hit) fields[i] = hit[1];
  });
  return fields;
}

/** A form's phone answer as a number the importer accepts ("+91 98765-43210" → "+919876543210"), else nothing. */
function cleanPhone(v: string): string | null {
  const digits = v.replace(/[^0-9+]/g, '').replace(/(?!^)\+/g, '');
  const count = digits.replace(/\D/g, '').length;
  return count >= 7 && count <= 15 ? digits : null;
}

/**
 * Convert CSV rows into raw records keyed by import field name (unknown columns ignored).
 * A file without a record-ID column (a Google Form export) is keyed by e-mail instead, so
 * re-importing the responses updates people rather than adding them twice.
 */
export function csvToRecords(rows: string[][]): { headerError: string | null; records: Record<string, unknown>[] } {
  const [header, ...body] = rows;
  if (!header) return { headerError: 'The file is empty.', records: [] };
  const fields = fieldsFor(header);
  const byEmail = !fields.includes('sourceRecordId');
  if (!fields.includes('fullName') || (byEmail && !fields.includes('email'))) {
    return {
      headerError:
        'The CSV needs a name column and either an e-mail column (as in a Google Form export) or a "sourceRecordId" column.',
      records: [],
    };
  }
  const records = body.map((cells) => {
    const rec: Record<string, unknown> = {};
    fields.forEach((f, i) => {
      if (!f) return;
      const v = (cells[i] ?? '').trim();
      if (v === '') return;
      if (f === 'pickupRequired') rec[f] = /^(true|yes|y|1)$/i.test(v);
      else if (f === 'phone' && byEmail) {
        const phone = cleanPhone(v);
        if (phone) rec[f] = phone;
      } else rec[f] = v;
    });
    if (byEmail && typeof rec.email === 'string') rec.sourceRecordId = `form:${rec.email.toLowerCase()}`;
    return rec;
  });
  return { headerError: null, records };
}
