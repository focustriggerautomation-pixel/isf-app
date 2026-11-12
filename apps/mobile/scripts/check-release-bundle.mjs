// Fails when a production JS bundle contains strings that must never ship:
// the demo test logins or a privileged Supabase key. Run by `bundle:check`
// on the output of a production `expo export` (CI runs it on every change).
import { Buffer } from 'node:buffer';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const FORBIDDEN = [
  { pattern: 'Jathara@2026', why: 'demo test-account password' },
  { pattern: 'demo.isf.local', why: 'demo test-account e-mail' },
];

/** A real secret key (the bare `sb_secret_` prefix appears in supabase-js's own checks). */
const SECRET_KEY = /sb_secret_[A-Za-z0-9_-]{24,}/g;
const looksRandom = (s) => /[0-9]/.test(s) && /[A-Z]/.test(s) && /[a-z]/.test(s);
/** A legacy JWT key whose payload grants the service role. */
const JWT = /eyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g;
const isServiceRoleJwt = (payload) => {
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).role === 'service_role';
  } catch {
    return false;
  }
};

const dir = process.argv[2];
if (!dir) {
  console.error('Usage: node scripts/check-release-bundle.mjs <export dir>');
  process.exit(2);
}

const files = [];
(function walk(d) {
  for (const name of readdirSync(d)) {
    const p = join(d, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(js|hbc)$/.test(name)) files.push(p);
  }
})(join(dir, '_expo', 'static', 'js'));

if (files.length === 0) {
  console.error(`No JS bundles found under ${dir}; did the export run?`);
  process.exit(2);
}

const problems = [];
for (const file of files) {
  const text = readFileSync(file).toString('latin1');
  for (const { pattern, why } of FORBIDDEN) if (text.includes(pattern)) problems.push(`${file}: ${why}`);
  for (const [key] of text.matchAll(SECRET_KEY)) {
    if (looksRandom(key.slice('sb_secret_'.length))) problems.push(`${file}: Supabase secret key`);
  }
  for (const [, payload] of text.matchAll(JWT)) {
    if (isServiceRoleJwt(payload)) problems.push(`${file}: service-role JWT`);
  }
}

if (problems.length) {
  console.error(`Release bundle contains values that must not ship:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`Release bundle check passed (${files.length} bundles scanned).`);
