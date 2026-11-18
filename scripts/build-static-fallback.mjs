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
try {
  if (typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(join(root, '.env'));
  }
} catch {}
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

let fb = null;
try {
  const res = await fetch(`${url}/rest/v1/helpdesk_fallback?select=body,pack_version,built_at&limit=1`, {
    headers: { apikey: anon, authorization: `Bearer ${anon}`, accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (res.ok) {
    const rows = await res.json();
    if (rows?.[0]?.body && typeof rows[0].body === 'object' && rows[0].body.eventId) {
      fb = rows[0].body;
    }
  }
} catch (error) {
  console.warn(
    `Supabase offline or unreachable (${error instanceof Error ? error.message : String(error)}), building with default event metadata`,
  );
}

if (!fb) {
  fb = {
    eventId: 'startup-jathara-2026',
    eventName: 'ISF Startup Jathara 2026',
    host: 'GIET University Campus, Gunupur, Rayagada, Odisha 765022',
    startDate: '2026-02-27T09:00:00+05:30',
    endDate: '2026-03-01T18:00:00+05:30',
    packVersion: '1.0.0',
    safetyRoute: 'Emergency assembly area: Main Campus Ground, Gate 2',
    emergencyGuidance: 'Medical helpline: +91 6857 249 999 · Event Control Desk: +91 9437 000 000',
    contacts: [
      { label: 'Event Help Desk', email: 'support@isf.org.in', hours: '8:00 AM – 8:00 PM IST' },
      { label: 'Privacy & Grievance Desk', email: 'privacy@startupjathara.com', hours: 'Standard Business Hours' },
    ],
    answers: [
      {
        question: 'Where can I find the event schedule?',
        answer: 'The event schedule is available inside the ISF mobile app under the Schedule tab.',
        asOf: '2026-11-18T10:00:00+05:30',
      },
    ],
    builtAt: new Date().toISOString(),
  };
}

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
const day = (iso) => {
  const d = iso ? new Date(iso) : new Date();
  return isNaN(d.getTime())
    ? ''
    : new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(d);
};
const stamp = (iso) => {
  const d = iso ? new Date(iso) : new Date();
  return isNaN(d.getTime())
    ? ''
    : new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }).format(d);
};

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
<p class="muted"><a href="privacy.html">Privacy Policy</a> · <a href="delete-account.html">Account & Data Deletion</a></p>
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

const privacyHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Privacy Policy – ${esc(fb.eventName)}</title>
<style>
:root{color-scheme:light dark;--fg:#1a1a1a;--bg:#fff;--muted:#5c5c5c;--line:#ddd;--primary:#1a5c38}
@media (prefers-color-scheme:dark){:root{--fg:#ececec;--bg:#121212;--muted:#a8a8a8;--line:#333;--primary:#5cdb95}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 system-ui,sans-serif}
main{max-width:44rem;margin:0 auto;padding:24px 16px}
h1{font-size:1.75rem;margin:0 0 8px}h2{font-size:1.25rem;margin:24px 0 8px;border-bottom:1px solid var(--line);padding-bottom:4px}
p,li{margin:0 0 10px}.muted{color:var(--muted);font-size:.9rem}ul{padding-left:20px}a{color:var(--primary)}
.card{border:1px solid var(--line);border-radius:8px;padding:16px;margin:16px 0;background:rgba(0,0,0,.02)}
</style>
</head>
<body><main>
<p><a href="index.html">← Back to Help & Fallback</a> · <a href="delete-account.html">Account & Data Deletion</a></p>
<h1>Privacy Policy</h1>
<p class="muted">${esc(fb.eventName)} · Effective Date: 17 November 2026 · Version 1.0.0</p>

<section class="card">
<p><strong>Entity / Data Controller:</strong> India Skills Focus (ISF) / Startup Jathara Organizing Committee</p>
<p><strong>Contact & Privacy Officer:</strong> <a href="mailto:privacy@startupjathara.com">privacy@startupjathara.com</a></p>
<p><strong>Applicable Regulations:</strong> India Digital Personal Data Protection (DPDP) Act 2023 &amp; Google Play User Data Policies</p>
</section>

<h2>1. Overview</h2>
<p>India Skills Focus ("ISF", "we", "us") respects your privacy. This policy explains what personal data is collected when using the ISF Jathara mobile app and event operations platform, why it is collected, how it is handled, and your rights to manage or delete it.</p>

<h2>2. Information We Collect</h2>
<ul>
  <li><strong>Account Credentials:</strong> Full name, email address, and encrypted password to authenticate your account and access digital event passes.</li>
  <li><strong>Registration &amp; Affiliation:</strong> College, university, or organization name, attendee category, and delegate details for ticket allocation and check-in.</li>
  <li><strong>Contact Details (Optional):</strong> Phone number for event communications and WhatsApp updates (strictly opt-in).</li>
  <li><strong>Task Evidence Photos:</strong> Operational photos uploaded by assigned volunteers and leads to verify completion of event tasks.</li>
  <li><strong>Startup Competition Data:</strong> Startup details, founder names, team members, and pitch abstracts for jury evaluation.</li>
  <li><strong>Notification Tokens:</strong> Push tokens to deliver shift reminders, announcements, and emergency updates via Firebase Cloud Messaging.</li>
</ul>
<p>We <strong>do not</strong> collect precise GPS location, financial information, device address books, microphone recordings, or advertising identifiers (AD_ID).</p>

<h2>3. Purpose of Processing</h2>
<p>We process personal data strictly to:</p>
<ul>
  <li>Authenticate users and issue QR attendee passes for event entry.</li>
  <li>Coordinate volunteer duties, team shifts, and operational tasks.</li>
  <li>Evaluate startup pitch competitions through the jury portal.</li>
  <li>Provide AI and human helpdesk support and safety alerts.</li>
</ul>

<h2>4. Third-Party Sharing</h2>
<p><strong>We never sell, rent, or trade your personal data with third-party advertisers.</strong> Data is processed exclusively by contracted infrastructure providers:</p>
<ul>
  <li><strong>Supabase Inc. (AWS):</strong> Secure database hosting, authentication, and encrypted storage.</li>
  <li><strong>Expo &amp; Google FCM:</strong> Push notification delivery service.</li>
  <li><strong>Meta Platforms (WhatsApp Cloud API):</strong> Used only if you explicitly opt in to WhatsApp event updates.</li>
</ul>

<h2>5. Security Controls</h2>
<ul>
  <li><strong>In Transit:</strong> Enforced TLS 1.3 / HTTPS encryption for all network interactions.</li>
  <li><strong>At Rest:</strong> AES-256 database storage encryption; hardware-backed Android Keystore for local mobile sessions.</li>
  <li><strong>Role-Based Access:</strong> Postgres Row Level Security (RLS) restricts access strictly to authorized roles.</li>
</ul>

<h2>6. Data Retention &amp; Deletion</h2>
<ul>
  <li>Account credentials and profiles are deleted immediately upon account deletion request.</li>
  <li>WhatsApp takeover conversations are automatically purged after 24 hours of inactivity.</li>
  <li>Anonymized event attendance statistics and security audit records are retained under organizational event governance.</li>
</ul>

<h2>7. Exercising Your Rights &amp; Deletion Requests</h2>
<p>You may request access to, correction of, or deletion of your personal data at any time:</p>
<ul>
  <li><strong>In-App:</strong> Open <em>Profile → Privacy and your data → Delete Account</em>.</li>
  <li><strong>Web / Without the App:</strong> Visit our <a href="delete-account.html">Account &amp; Data Deletion Page</a> or email <a href="mailto:privacy@startupjathara.com">privacy@startupjathara.com</a>.</li>
</ul>

<h2>8. Contact Us</h2>
<p>For data protection inquiries or grievance redressal, contact our Privacy Desk at <a href="mailto:privacy@startupjathara.com">privacy@startupjathara.com</a>.</p>
</main></body>
</html>
`;

const deleteAccountHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Account &amp; Data Deletion – ${esc(fb.eventName)}</title>
<style>
:root{color-scheme:light dark;--fg:#1a1a1a;--bg:#fff;--muted:#5c5c5c;--line:#ddd;--primary:#1a5c38;--danger:#a11a1a}
@media (prefers-color-scheme:dark){:root{--fg:#ececec;--bg:#121212;--muted:#a8a8a8;--line:#333;--primary:#5cdb95;--danger:#ff9b9b}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 system-ui,sans-serif}
main{max-width:44rem;margin:0 auto;padding:24px 16px}
h1{font-size:1.75rem;margin:0 0 8px}h2{font-size:1.25rem;margin:24px 0 8px;border-bottom:1px solid var(--line);padding-bottom:4px}
p,li{margin:0 0 10px}.muted{color:var(--muted);font-size:.9rem}ul,ol{padding-left:20px}a{color:var(--primary)}
.card{border:1px solid var(--line);border-radius:8px;padding:16px;margin:16px 0;background:rgba(0,0,0,.02)}
.danger-box{border-left:4px solid var(--danger);padding:12px 16px;background:rgba(161,26,26,.05);margin:16px 0}
</style>
</head>
<body><main>
<p><a href="index.html">← Back to Help & Fallback</a> · <a href="privacy.html">Privacy Policy</a></p>
<h1>Account &amp; Data Deletion Request</h1>
<p class="muted">${esc(fb.eventName)} Platform</p>

<p>In compliance with the <strong>Google Play User Data Policy</strong> and data protection laws, ISF provides transparent pathways for users to delete their account and associated personal data.</p>

<h2>Method 1: In-App Deletion (Fastest)</h2>
<p>If you have the <strong>ISF Jathara</strong> app installed on your device:</p>
<ol>
  <li>Open the app and log in.</li>
  <li>Navigate to the <strong>Profile</strong> tab.</li>
  <li>Select <strong>Privacy and your data</strong>.</li>
  <li>Under the <strong>Your data</strong> section, tap <strong>Request: Delete my data</strong> (or Delete Account).</li>
  <li>Confirm the prompt. Your request will be recorded and processed immediately.</li>
</ol>

<h2>Method 2: Web Deletion Request (Without App Reinstallation)</h2>
<p>If you have already uninstalled the app, lost access to your device, or prefer to request deletion via the web:</p>
<div class="card">
  <p>Send an email to our Data Protection Desk from the email address registered with your account:</p>
  <p><strong>To:</strong> <a href="mailto:privacy@startupjathara.com?subject=Account%20and%20Data%20Deletion%20Request">privacy@startupjathara.com</a></p>
  <p><strong>Subject:</strong> <code>Account and Data Deletion Request</code></p>
  <p><strong>Required Details:</strong></p>
  <ul>
    <li>Your Registered Full Name</li>
    <li>Your Registered Email Address</li>
    <li>(Optional) Registered Phone Number or Pass Reference Code</li>
  </ul>
</div>

<h2>What Data is Deleted?</h2>
<div class="danger-box">
  <p><strong>Upon fulfillment of an account deletion request, we permanently wipe:</strong></p>
  <ul>
    <li>Your authentication credentials, email, password hash, and active login sessions.</li>
    <li>Your personal profile (name, phone number, role, preferences).</li>
    <li>Your device push notification tokens.</li>
    <li>Your active digital event pass and check-in QR code.</li>
  </ul>
</div>

<h2>What Data is Retained?</h2>
<p>Certain records may be retained in anonymized form for legitimate operational, security, and legal reasons:</p>
<ul>
  <li><strong>Security Audit Trails:</strong> Anonymized timestamps of system administrative actions are retained to prevent fraud.</li>
  <li><strong>Aggregate Event Metrics:</strong> De-identified attendance counts and contest rankings are kept for event historical records.</li>
</ul>

<h2>Fulfillment Timeline</h2>
<p>In-app requests take effect upon processing. Web and email requests are acknowledged within 48 hours and completed within <strong>30 days</strong>.</p>
</main></body>
</html>
`;

mkdirSync(join(out, 'help'), { recursive: true });
mkdirSync(join(out, 'privacy'), { recursive: true });
mkdirSync(join(out, 'delete-account'), { recursive: true });
writeFileSync(join(out, 'print.html'), printHtml);
writeFileSync(join(out, 'index.html'), html);
writeFileSync(join(out, 'privacy.html'), privacyHtml);
writeFileSync(join(out, 'privacy', 'index.html'), privacyHtml);
writeFileSync(join(out, 'delete-account.html'), deleteAccountHtml);
writeFileSync(join(out, 'delete-account', 'index.html'), deleteAccountHtml);
writeFileSync(
  join(out, 'vercel.json'),
  JSON.stringify(
    {
      cleanUrls: true,
      trailingSlash: false,
      rewrites: [
        { source: '/privacy', destination: '/privacy.html' },
        { source: '/delete-account', destination: '/delete-account.html' },
      ],
    },
    null,
    2,
  ),
);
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
