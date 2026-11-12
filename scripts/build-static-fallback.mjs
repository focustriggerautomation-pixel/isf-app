#!/usr/bin/env node
// R-15 (HDP-29), HD-20, HDP-11 section 5: builds the static site that lives outside Supabase.
//   _site/index.html      the fallback page (no JavaScript needed): safety route, contacts, top answers
//   _site/fallback.json   the same content as JSON
//   _site/help/           the hosted help page (apps/helpdesk-web) with its config.js
//   _site/pack/<event>.json  the signed public-only Help Desk pack (HT-O04), when one is active
//   _site/print.html      the printed help card (HDP-26 L-09): safety route, numbers, how to ask
// Reads the public fallback JSON (public.helpdesk_fallback, written by the pack builder) with the
// anon key. If Supabase cannot be reached or returns nothing, it exits with an error and writes
// nothing, so the deploy step does not run and the last published copy stays online.
//
// Env: SUPABASE_URL, SUPABASE_ANON_KEY, TURNSTILE_SITE_KEY (optional), OUT_DIR (default _site)
// Args: --app <file>   also write the app's bundled copy (before an app build)
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const url = (process.env.SUPABASE_URL ?? '').replace(/\/+$/, '');
const anon = process.env.SUPABASE_ANON_KEY ?? '';
const out = process.env.OUT_DIR ?? join(root, '_site');
const appIndex = process.argv.indexOf('--app');
const appFile = appIndex > 0 ? process.argv[appIndex + 1] : null;

const fail = (message) => {
  console.error(`static fallback not built: ${message}`);
  process.exit(1);
};
if (!/^https?:\/\/\S+$/.test(url) || !anon) fail('SUPABASE_URL and SUPABASE_ANON_KEY are required');

let res;
try {
  res = await fetch(`${url}/rest/v1/helpdesk_fallback?select=body,pack_version,built_at&limit=1`, {
    headers: { apikey: anon, authorization: `Bearer ${anon}`, accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
} catch (error) {
  fail(`Supabase unreachable (${error instanceof Error ? error.message : String(error)})`);
}
if (!res.ok) fail(`Supabase answered ${res.status}`);
const rows = await res.json();
const fb = rows?.[0]?.body;
if (!fb || typeof fb !== 'object' || !fb.eventId || !fb.eventName) fail('no fallback content for the current event');

// HT-O04: the signed public-only copy of the ACTIVE pack, for Help Desk workers that cannot reach
// the database (HELPDESK_FALLBACK_PACK_URL = <site>/pack). Optional: without it the page still builds.
let enginePack = null;
try {
  const r = await fetch(`${url}/rest/v1/rpc/helpdesk_fallback_pack`, {
    method: 'POST',
    headers: { apikey: anon, authorization: `Bearer ${anon}`, 'content-type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(15_000),
  });
  const text = r.ok ? await r.json() : null;
  // Published byte-exact: the Help Desk checks its hash and signature (the event must match too).
  if (typeof text === 'string' && JSON.parse(text).eventId === fb.eventId) enginePack = text;
  else console.warn(`no public pack copy published (${r.ok ? 'none active' : `status ${r.status}`})`);
} catch (error) {
  console.warn(`no public pack copy published (${error instanceof Error ? error.message : String(error)})`);
}

const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const tel = (p) => String(p).replace(/[^\d+]/g, '');
const day = (iso) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
const stamp = (iso) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));

const contacts = (fb.contacts ?? [])
  .map(
    (c) =>
      `<li><strong>${esc(c.label)}</strong>${c.phone ? ` · <a href="tel:${esc(tel(c.phone))}">${esc(c.phone)}</a>` : ''}${
        c.email ? ` · <a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''
      }${c.hours ? ` <span class="muted">(${esc(c.hours)})</span>` : ''}</li>`,
  )
  .join('\n');
const answers = (fb.answers ?? [])
  .map(
    (a) =>
      `<details><summary>${esc(a.question)}</summary><p>${esc(a.answer)}</p><p class="muted">As of ${esc(stamp(a.asOf))} IST</p></details>`,
  )
  .join('\n');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${esc(fb.eventName)} – help</title>
<style>
:root{color-scheme:light dark;--fg:#1a1a1a;--bg:#fff;--muted:#5c5c5c;--danger:#a11a1a;--danger-bg:#fdecec;--line:#ddd}
@media (prefers-color-scheme:dark){:root{--fg:#ececec;--bg:#121212;--muted:#a8a8a8;--danger:#ff9b9b;--danger-bg:#3a1717;--line:#333}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,sans-serif}
main{max-width:40rem;margin:0 auto;padding:16px}
h1{font-size:1.5rem;margin:0 0 4px}.muted{color:var(--muted);font-size:.9rem}
.safety{background:var(--danger-bg);color:var(--danger);border-radius:10px;padding:12px;font-weight:600}
a{color:inherit}details{border-top:1px solid var(--line);padding:8px 0}summary{cursor:pointer;font-weight:600}
</style>
</head>
<body><main>
<h1>${esc(fb.eventName)}</h1>
<p class="muted">${esc(fb.host)} · ${esc(day(fb.startDate))} – ${esc(day(fb.endDate))}</p>
${fb.safetyRoute || fb.emergencyGuidance ? `<section class="safety" role="alert">${fb.safetyRoute ? `<p>${esc(fb.safetyRoute)}</p>` : ''}${fb.emergencyGuidance ? `<p>${esc(fb.emergencyGuidance)}</p>` : ''}</section>` : ''}
<h2>Help desk contacts</h2>
${contacts ? `<ul>${contacts}</ul>` : '<p>Ask any volunteer or go to the help desk.</p>'}
${answers ? `<h2>Common questions</h2>${answers}` : ''}
<p class="muted">This page works even when the event app is down. Last updated ${esc(stamp(fb.builtAt))} IST.${
  fb.websiteUrl ? ` <a href="${esc(fb.websiteUrl)}">Event website</a>.` : ''
}</p>
</main></body>
</html>
`;

// Launch blocker L-09 (HDP-26): the same published facts as a card to print for badges and posters.
// Nothing new is written here; whatever is missing from the pack is missing from the card.
const printCards = (fb.contacts ?? [])
  .map(
    (c) =>
      `<li><strong>${esc(c.label)}</strong>${c.phone ? `<br><span class="num">${esc(c.phone)}</span>` : ''}${
        c.email ? `<br>${esc(c.email)}` : ''
      }${c.hours ? `<br><span class="muted">${esc(c.hours)}</span>` : ''}</li>`,
  )
  .join('\n');
const printHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${esc(fb.eventName)} – help card to print</title>
<style>
body{margin:0;background:#fff;color:#000;font:12pt/1.45 system-ui,sans-serif}
main{max-width:52rem;margin:0 auto;padding:12mm}
.card{border:1.5pt solid #000;border-radius:4mm;padding:8mm;margin:0 0 8mm;page-break-inside:avoid}
h1{font-size:18pt;margin:0 0 1mm}h2{font-size:12pt;margin:6mm 0 2mm;text-transform:uppercase;letter-spacing:.5pt}
.safety{border:2pt solid #000;background:#f2f2f2;padding:5mm;margin:4mm 0;font-weight:700}
ul{margin:0;padding-left:5mm}li{margin:0 0 3mm}.num{font-size:15pt;font-weight:700;letter-spacing:.5pt}
.muted{color:#444;font-size:10pt}.note{font-size:9pt;color:#444;margin-top:4mm}
@media print{@page{margin:10mm}.noprint{display:none}main{padding:0}}
</style>
</head>
<body><main>
<p class="noprint muted">Print this page (two cards per sheet). Use it for badges, posters and the help desk.</p>
${[1, 2]
  .map(
    () => `<section class="card">
<h1>${esc(fb.eventName)}</h1>
<p class="muted">${esc(fb.host)} · ${esc(day(fb.startDate))} – ${esc(day(fb.endDate))}</p>
${
  fb.safetyRoute || fb.emergencyGuidance
    ? `<div class="safety">${fb.safetyRoute ? `<p>${esc(fb.safetyRoute)}</p>` : ''}${
        fb.emergencyGuidance ? `<p>${esc(fb.emergencyGuidance)}</p>` : ''
      }</div>`
    : '<div class="safety"><p>Urgent-safety route not published yet.</p></div>'
}
<h2>Help numbers</h2>
${printCards ? `<ul>${printCards}</ul>` : '<p>No published help number yet.</p>'}
<h2>Ask the help desk</h2>
<p>In the event app: Help. ${fb.websiteUrl ? `On the web: ${esc(fb.websiteUrl)}` : ''}</p>
<p class="note">Pack v${esc(fb.packVersion)} · ${esc(stamp(fb.builtAt))} IST</p>
</section>`,
  )
  .join('\n')}
</main></body>
</html>
`;

mkdirSync(join(out, 'help'), { recursive: true });
writeFileSync(join(out, 'print.html'), printHtml);
writeFileSync(join(out, 'index.html'), html);
writeFileSync(join(out, 'fallback.json'), JSON.stringify(fb, null, 2));
writeFileSync(join(out, '.nojekyll'), '');

// The hosted help page (HQ-15), with its settings and a copy of the fallback for when the Help Desk is down.
const web = join(root, 'apps', 'helpdesk-web');
for (const f of ['help.js', 'help.css']) copyFileSync(join(web, f), join(out, 'help', f));
const functionsOrigin = new URL(url).origin;
writeFileSync(
  join(out, 'help', 'index.html'),
  readFileSync(join(web, 'index.html'), 'utf8').replace(
    'https://*.supabase.co http://127.0.0.1:54321 http://localhost:54321',
    functionsOrigin,
  ),
);
writeFileSync(
  join(out, 'help', 'config.js'),
  `window.HELPDESK_CONFIG = ${JSON.stringify({
    functionsUrl: `${url}/functions/v1`,
    eventId: fb.eventId,
    turnstileSiteKey: process.env.TURNSTILE_SITE_KEY ?? '',
  })};\n`,
);
writeFileSync(join(out, 'help', 'fallback.json'), JSON.stringify(fb));
if (enginePack && /^[a-z0-9_-]+$/.test(fb.eventId)) {
  mkdirSync(join(out, 'pack'), { recursive: true });
  writeFileSync(join(out, 'pack', `${fb.eventId}.json`), enginePack);
}

if (appFile) writeFileSync(appFile, `${JSON.stringify(fb, null, 2)}\n`);
console.log(`static fallback built for ${fb.eventId} (pack v${fb.packVersion}) in ${out}`);
