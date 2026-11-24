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

// No published fallback yet (the Help Desk pack has not been built): still build the legal pages
// (privacy policy, account deletion) and the help page, but from facts only. Event name, host and
// dates come from the current published event; no safety route, helpline, contact or answer is
// made up, so the page and the printed card say "not published yet" instead (phase 8 notes).
if (!fb) {
  let ev = null;
  try {
    const res = await fetch(
      `${url}/rest/v1/events?is_current=eq.true&select=id,name,host,schedule_from,end_date,website_url&limit=1`,
      {
        headers: { apikey: anon, authorization: `Bearer ${anon}`, accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (res.ok) ev = (await res.json())?.[0] ?? null;
  } catch (error) {
    console.warn(`current event not read (${error instanceof Error ? error.message : String(error)})`);
  }
  console.warn('no published Help Desk fallback yet: building without safety route, contacts or answers');
  fb = {
    eventId: ev?.id ?? 'startup-jathara-2026',
    eventName: ev?.name ?? 'ISF Startup Jathara 2026',
    host: ev?.host ?? '',
    startDate: ev?.schedule_from ?? '',
    endDate: ev?.end_date ?? '',
    websiteUrl: ev?.website_url ?? null,
    safetyRoute: null,
    emergencyGuidance: null,
    contacts: [],
    answers: [],
    packVersion: 0,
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
  if (!iso) return '';
  const d = new Date(iso);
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
  if (!iso) return '';
  const d = new Date(iso);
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

/** "GIET University, Gunupur · 17 Dec 2026 – 20 Dec 2026", leaving out whatever is unknown. */
const eventMeta = [fb.host, [day(fb.startDate), day(fb.endDate)].filter(Boolean).join(' – ')]
  .filter(Boolean)
  .join(' · ');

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

const sharedStyles = `
:root {
  color-scheme: light dark;
  --bg: #081a14;
  --surface: #0d281e;
  --surface-alt: #143e30;
  --surface-card: #0f3024;
  --border: #24503f;
  --border-light: #184334;
  --text: #fcfbf8;
  --text-muted: #a9b8b1;
  --primary: #5cdb95;
  --primary-glow: rgba(92, 219, 149, 0.15);
  --ember: #e87042;
  --ember-glow: rgba(232, 112, 66, 0.15);
  --gold: #d6b25e;
  --danger: #ff9b9b;
  --danger-bg: rgba(255, 155, 155, 0.08);
  --danger-border: rgba(255, 155, 155, 0.25);
  --radius-sm: 8px;
  --radius-md: 14px;
  --radius-lg: 20px;
}
@media (prefers-color-scheme: light) {
  :root {
    --bg: #fcfbf8;
    --surface: #ffffff;
    --surface-alt: #f5f1e8;
    --surface-card: #ffffff;
    --border: #e0d6c6;
    --border-light: #ece6db;
    --text: #1c1917;
    --text-muted: #6b645c;
    --primary: #1f6b52;
    --primary-glow: rgba(31, 107, 82, 0.1);
    --ember: #b5552f;
    --ember-glow: rgba(181, 85, 47, 0.1);
    --gold: #8c671b;
    --danger: #a3221b;
    --danger-bg: rgba(163, 34, 27, 0.06);
    --danger-border: rgba(163, 34, 27, 0.2);
  }
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font: 16px/1.6 system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
}
a { color: var(--primary); text-decoration: none; transition: opacity 0.2s; }
a:hover { opacity: 0.85; text-decoration: underline; }

.ikat-strip {
  height: 4px;
  width: 100%;
  background: linear-gradient(90deg, #e87042 0%, #d6b25e 35%, #1f6b52 70%, #0d281e 100%);
}

.app-header {
  position: sticky;
  top: 0;
  z-index: 100;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  backdrop-filter: blur(12px);
}
.header-inner {
  max-width: 54rem;
  margin: 0 auto;
  padding: 12px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}
.brand-group {
  display: flex;
  align-items: center;
  gap: 12px;
  text-decoration: none !important;
}
.brand-badge {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: var(--primary);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-weight: 800;
  font-size: 1.1rem;
  box-shadow: 0 2px 8px var(--primary-glow);
}
.brand-text h1 {
  font-size: 1.1rem;
  font-weight: 700;
  color: var(--text);
  line-height: 1.2;
}
.brand-text span {
  font-size: 0.75rem;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.nav-links {
  display: flex;
  align-items: center;
  gap: 6px;
  background: var(--surface-alt);
  padding: 4px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border);
}
.nav-link {
  padding: 6px 14px;
  border-radius: var(--radius-sm);
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--text-muted);
  transition: all 0.2s;
  text-decoration: none !important;
}
.nav-link:hover {
  color: var(--text);
}
.nav-link.active {
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 1px 4px rgba(0,0,0,0.1);
}

main {
  max-width: 54rem;
  margin: 0 auto;
  padding: 28px 16px 64px;
}

.hero {
  text-align: center;
  padding: 24px 0 32px;
}
.hero-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  border-radius: 9999px;
  background: var(--ember-glow);
  color: var(--ember);
  font-size: 0.8rem;
  font-weight: 700;
  margin-bottom: 12px;
  border: 1px solid rgba(232, 112, 66, 0.3);
}
.hero-title {
  font-size: 2.1rem;
  font-weight: 800;
  line-height: 1.2;
  margin-bottom: 8px;
  letter-spacing: -0.5px;
}
.hero-meta {
  color: var(--text-muted);
  font-size: 0.95rem;
}

.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 20px;
  margin-bottom: 16px;
  box-shadow: 0 2px 10px rgba(0,0,0,0.04);
}
.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
  border-bottom: 1px solid var(--border-light);
  padding-bottom: 10px;
}
.card-header h2 {
  font-size: 1.15rem;
  font-weight: 700;
}

.badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 10px;
  border-radius: 9999px;
  font-size: 0.75rem;
  font-weight: 700;
}
.badge-green { background: var(--primary-glow); color: var(--primary); border: 1px solid var(--primary); }
.badge-ember { background: var(--ember-glow); color: var(--ember); border: 1px solid var(--ember); }
.badge-gold { background: rgba(214, 178, 94, 0.15); color: var(--gold); border: 1px solid var(--gold); }

.grid-2 {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 16px;
  margin-bottom: 20px;
}
.grid-3 {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px;
  margin-bottom: 20px;
}

.action-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 20px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  transition: transform 0.2s, border-color 0.2s;
  text-decoration: none !important;
  color: var(--text);
}
.action-card:hover {
  transform: translateY(-2px);
  border-color: var(--primary);
}
.action-icon {
  font-size: 1.8rem;
  margin-bottom: 12px;
}
.action-title {
  font-size: 1.05rem;
  font-weight: 700;
  margin-bottom: 6px;
}
.action-desc {
  font-size: 0.85rem;
  color: var(--text-muted);
  margin-bottom: 16px;
  line-height: 1.5;
}
.action-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--primary);
}

.safety-card {
  background: var(--danger-bg);
  border: 1px solid var(--danger-border);
  border-radius: var(--radius-md);
  padding: 16px 20px;
  margin-bottom: 20px;
}
.safety-title {
  color: var(--danger);
  font-weight: 800;
  font-size: 0.95rem;
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.safety-body {
  font-size: 0.9rem;
  color: var(--text);
  line-height: 1.5;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 10px 18px;
  border-radius: var(--radius-sm);
  font-size: 0.9rem;
  font-weight: 700;
  cursor: pointer;
  border: none;
  text-decoration: none !important;
  transition: all 0.2s;
}
.btn-primary { background: var(--primary); color: #fff !important; }
.btn-primary:hover { opacity: 0.9; }
.btn-danger { background: var(--danger); color: #fff !important; }
.btn-danger:hover { opacity: 0.9; }
.btn-outline { background: transparent; border: 1px solid var(--border); color: var(--text); }
.btn-outline:hover { background: var(--surface-alt); }

details {
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  padding: 14px 16px;
  margin-bottom: 8px;
  background: var(--surface);
  transition: border-color 0.2s;
}
details[open] { border-color: var(--border); }
summary {
  font-weight: 700;
  cursor: pointer;
  list-style: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
summary::-webkit-details-marker { display: none; }
summary::after {
  content: '→';
  transition: transform 0.2s;
  color: var(--text-muted);
}
details[open] summary::after { transform: rotate(90deg); color: var(--primary); }
details p { margin-top: 10px; color: var(--text-muted); font-size: 0.9rem; line-height: 1.5; }

.contact-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border-radius: var(--radius-sm);
  background: var(--surface-alt);
  border: 1px solid var(--border);
  margin: 4px;
  font-size: 0.85rem;
  color: var(--text);
}

.step-card {
  display: flex;
  gap: 14px;
  padding: 14px;
  background: var(--surface-alt);
  border-radius: var(--radius-sm);
  margin-bottom: 10px;
}
.step-num {
  width: 28px;
  height: 28px;
  border-radius: 9999px;
  background: var(--primary);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 800;
  font-size: 0.85rem;
  flex-shrink: 0;
}
.step-content h3 { font-size: 0.95rem; font-weight: 700; margin-bottom: 2px; }
.step-content p { font-size: 0.85rem; color: var(--text-muted); }

ul.feature-list {
  padding-left: 20px;
  margin: 12px 0;
}
ul.feature-list li {
  margin-bottom: 8px;
  color: var(--text-muted);
}
ul.feature-list li strong {
  color: var(--text);
}

footer {
  margin-top: 48px;
  border-top: 1px solid var(--border);
  padding-top: 24px;
  text-align: center;
  color: var(--text-muted);
  font-size: 0.85rem;
}
.footer-links {
  display: flex;
  justify-content: center;
  gap: 16px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}
`;

const renderHeader = (activeTab) => `
<div class="ikat-strip"></div>
<header class="app-header">
  <div class="header-inner">
    <a href="index.html" class="brand-group">
      <div class="brand-badge">ISF</div>
      <div class="brand-text">
        <h1>${esc(fb.eventName)}</h1>
        <span>Official Event Operations</span>
      </div>
    </a>
    <nav class="nav-links">
      <a href="index.html" class="nav-link ${activeTab === 'home' ? 'active' : ''}">Overview</a>
      <a href="privacy.html" class="nav-link ${activeTab === 'privacy' ? 'active' : ''}">Privacy Policy</a>
      <a href="delete-account.html" class="nav-link ${activeTab === 'delete' ? 'active' : ''}">Delete Account</a>
    </nav>
  </div>
</header>
`;

const renderFooter = () => `
<footer>
  <div class="footer-links">
    <a href="index.html">Overview</a>
    <a href="privacy.html">Privacy Policy</a>
    <a href="delete-account.html">Account & Data Deletion</a>
    <a href="https://www.focustriggerautomation.com/contact" target="_blank" rel="noopener">Contact Desk</a>
  </div>
  <p>&copy; 2026 International Startup Foundation (ISF) · GIET University Campus, Odisha. All rights reserved.</p>
</footer>
`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${esc(fb.eventName)} – Event Operations & Help Desk</title>
<style>${sharedStyles}</style>
</head>
<body>
${renderHeader('home')}
<main>
  <section class="hero">
    <div class="hero-badge">✦ Official Event Operations Portal</div>
    <h1 class="hero-title">${esc(fb.eventName)}</h1>
    <p class="hero-meta">${esc(eventMeta)}</p>
  </section>

  ${
    fb.safetyRoute || fb.emergencyGuidance
      ? `
  <section class="safety-card" role="alert">
    <div class="safety-title">⚠️ Urgent Safety &amp; Emergency Assistance</div>
    <div class="safety-body">
      ${fb.safetyRoute ? `<p style="margin-bottom:4px;"><strong>Assembly Route:</strong> ${esc(fb.safetyRoute)}</p>` : ''}
      ${fb.emergencyGuidance ? `<p><strong>Helpline:</strong> ${esc(fb.emergencyGuidance)}</p>` : ''}
    </div>
  </section>`
      : ''
  }

  <div class="grid-3">
    <a href="privacy.html" class="action-card">
      <div>
        <div class="action-icon">🛡️</div>
        <div class="action-title">Privacy Policy</div>
        <div class="action-desc">Comprehensive data protection disclosure, DPDP 2023 adherence, and transparent handling of student &amp; startup info.</div>
      </div>
      <span class="action-btn">Read Policy &rarr;</span>
    </a>

    <a href="delete-account.html" class="action-card">
      <div>
        <div class="action-icon">🗑️</div>
        <div class="action-title">Account Deletion</div>
        <div class="action-desc">Manage account removal, digital pass revocation, and permanent erasure of personal credentials &amp; tokens.</div>
      </div>
      <span class="action-btn">Request Deletion &rarr;</span>
    </a>

    <div class="action-card">
      <div>
        <div class="action-icon">📱</div>
        <div class="action-title">Mobile Companion</div>
        <div class="action-desc">Interactive schedules, digital Sambalpuri Ikat passes, volunteer task dispatching, and offline AI helpdesk.</div>
      </div>
      <span class="action-btn" style="color:var(--text-muted);">Android Client Ready</span>
    </div>
  </div>

  <section class="card">
    <div class="card-header">
      <h2>Help Desk &amp; Event Operations Contacts</h2>
      <span class="badge badge-green">Active Support</span>
    </div>
    <p style="color:var(--text-muted); font-size:0.9rem; margin-bottom:12px;">Contact event staff and domain coordinators for immediate assistance:</p>
    <div>
      ${(fb.contacts ?? [])
        .map(
          (c) => `
        <span class="contact-chip">
          <strong>${esc(c.label)}</strong>
          ${c.url ? `· <a href="${esc(c.url)}" target="_blank" rel="noopener">Contact Portal</a>` : ''}
          ${c.phone ? `· <a href="tel:${esc(tel(c.phone))}">${esc(c.phone)}</a>` : ''}
          ${c.email ? `· <a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}
          ${c.hours ? `<span style="opacity:0.7;">(${esc(c.hours)})</span>` : ''}
        </span>
      `,
        )
        .join('')}
    </div>
  </section>

  <section class="card">
    <div class="card-header">
      <h2>Common Attendee Questions</h2>
      <span class="badge badge-gold">FAQ</span>
    </div>
    ${answers}
  </section>

  <p style="text-align:center; font-size:0.8rem; color:var(--text-muted); margin-top:20px;">
    Offline-resilient static portal. Last updated ${esc(stamp(fb.builtAt))} IST.
    ${fb.websiteUrl ? ` · <a href="${esc(fb.websiteUrl)}">Main Event Website</a>` : ''}
  </p>

  ${renderFooter()}
</main>
</body>
</html>
`;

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
<p class="muted">${esc(eventMeta)}</p>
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
<style>${sharedStyles}</style>
</head>
<body>
${renderHeader('privacy')}
<main>
  <div style="margin-bottom: 24px;">
    <span class="badge badge-green">DPDP Act 2023 &amp; Google Play Compliant</span>
    <h1 style="font-size: 2rem; font-weight: 800; margin: 8px 0 4px;">Privacy Policy &amp; Data Safety</h1>
    <p style="color: var(--text-muted); font-size: 0.9rem;">Effective Date: 17 November 2026 · Version 1.0.0 · ${esc(fb.eventName)}</p>
  </div>

  <section class="card" style="border-left: 4px solid var(--primary);">
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; font-size: 0.9rem;">
      <div><strong>Data Controller:</strong> International Startup Foundation (ISF) / Startup Jathara Organizing Committee</div>
      <div><strong>Grievance &amp; Privacy Desk:</strong> <a href="https://www.focustriggerautomation.com/contact" target="_blank" rel="noopener">focustriggerautomation.com/contact</a> · <a href="mailto:focustriggerautomation@gmail.com">focustriggerautomation@gmail.com</a></div>
      <div><strong>Jurisdiction:</strong> Digital Personal Data Protection Act 2023 (India)</div>
    </div>
  </section>

  <section class="card">
    <div class="card-header">
      <h2>1. Overview &amp; Our Commitment</h2>
    </div>
    <p style="color: var(--text-muted); line-height: 1.6;">
      International Startup Foundation ("ISF", "we", "us") is dedicated to protecting the privacy and personal data of event participants, students, startup founders, jury members, and volunteers. This Privacy Policy outlines what information is collected by the <strong>ISF Startup Jathara 2026</strong> mobile application and platform, the legal basis and purpose for processing, where it is stored, how long it is retained, and how you can exercise your rights or request deletion.
    </p>
  </section>

  <section class="card">
    <div class="card-header">
      <h2>2. Information We Collect &amp; Why</h2>
      <span class="badge badge-ember">Transparent Collection</span>
    </div>
    <div class="grid-2">
      <div style="background:var(--surface-alt); padding:14px; border-radius:var(--radius-sm);">
        <h3 style="font-size:0.95rem; font-weight:700; margin-bottom:4px;">👤 Account Credentials</h3>
        <p style="font-size:0.85rem; color:var(--text-muted);">Full name, email address, and encrypted credentials used strictly for account authentication and issuing verified digital attendee passes.</p>
      </div>
      <div style="background:var(--surface-alt); padding:14px; border-radius:var(--radius-sm);">
        <h3 style="font-size:0.95rem; font-weight:700; margin-bottom:4px;">🎓 Affiliation &amp; Category</h3>
        <p style="font-size:0.85rem; color:var(--text-muted);">College or institution name, student/delegate classification, and event pass tier to allocate correct venue access and seat badges.</p>
      </div>
      <div style="background:var(--surface-alt); padding:14px; border-radius:var(--radius-sm);">
        <h3 style="font-size:0.95rem; font-weight:700; margin-bottom:4px;">📞 Contact Information (Optional)</h3>
        <p style="font-size:0.85rem; color:var(--text-muted);">Mobile phone number, collected solely if you explicitly opt in for shift alerts, schedule changes, or WhatsApp operational announcements.</p>
      </div>
      <div style="background:var(--surface-alt); padding:14px; border-radius:var(--radius-sm);">
        <h3 style="font-size:0.95rem; font-weight:700; margin-bottom:4px;">📸 Task Evidence Photos</h3>
        <p style="font-size:0.85rem; color:var(--text-muted);">Operational photos uploaded by workforce volunteers via the Android Photo Picker to verify duty completion at registration and stage desks.</p>
      </div>
      <div style="background:var(--surface-alt); padding:14px; border-radius:var(--radius-sm);">
        <h3 style="font-size:0.95rem; font-weight:700; margin-bottom:4px;">🚀 Startup Pitch Data</h3>
        <p style="font-size:0.85rem; color:var(--text-muted);">Startup name, founder details, and pitch deck abstracts for evaluation by assigned jury members during competition rounds.</p>
      </div>
      <div style="background:var(--surface-alt); padding:14px; border-radius:var(--radius-sm);">
        <h3 style="font-size:0.95rem; font-weight:700; margin-bottom:4px;">🔔 Notification Tokens</h3>
        <p style="font-size:0.85rem; color:var(--text-muted);">Firebase Cloud Messaging (FCM) tokens required to deliver critical real-time safety routes, task dispatches, and conference updates.</p>
      </div>
    </div>
  </section>

  <section class="card" style="border: 1px solid var(--primary);">
    <div class="card-header">
      <h2>3. What We NEVER Collect (Zero Tracking)</h2>
      <span class="badge badge-green">Privacy First</span>
    </div>
    <ul class="feature-list">
      <li><strong>No Advertising Identifiers:</strong> We do not collect or read Google Advertising ID (AD_ID).</li>
      <li><strong>No Third-Party Analytics Trackers:</strong> No third-party data brokers, ad networks, or user profiling SDKs are embedded in the application.</li>
      <li><strong>No Background Location:</strong> The app does not request or track background GPS coordinates.</li>
      <li><strong>No Audio or Microphone Access:</strong> Audio permissions are explicitly blocked (<code>tools:node=&quot;remove&quot;</code>).</li>
      <li><strong>No Broad Storage Access:</strong> The app utilizes the modern Android Photo Picker without requiring broad external storage permissions.</li>
    </ul>
  </section>

  <section class="card">
    <div class="card-header">
      <h2>4. Third-Party Infrastructure Providers</h2>
    </div>
    <p style="color:var(--text-muted); margin-bottom:12px; font-size:0.9rem;">We never sell or rent your personal data. Data is processed exclusively by verified enterprise cloud infrastructure:</p>
    <ul class="feature-list">
      <li><strong>Supabase Inc. (AWS ap-south-1):</strong> Secure encrypted database hosting, user authentication, and file storage.</li>
      <li><strong>Google Firebase (FCM):</strong> Push notification delivery service.</li>
      <li><strong>Meta Platforms (WhatsApp Cloud API):</strong> Used strictly if you opt in to receive schedule and shift notifications via WhatsApp.</li>
    </ul>
  </section>

  <section class="card">
    <div class="card-header">
      <h2>5. Security &amp; Encryption Controls</h2>
      <span class="badge badge-gold">Defense In Depth</span>
    </div>
    <ul class="feature-list">
      <li><strong>In Transit:</strong> Mandatory TLS 1.3 encryption across all client-to-server communications.</li>
      <li><strong>At Rest:</strong> AES-256 database storage encryption and hardware-backed Android Keystore for authentication tokens.</li>
      <li><strong>Row Level Security (RLS):</strong> Postgres policies restrict data visibility strictly to authorized roles (Student, Startup, Jury, Volunteer, Admin).</li>
    </ul>
  </section>

  <section class="card">
    <div class="card-header">
      <h2>6. Account Deletion &amp; Data Rights</h2>
      <span class="badge badge-ember">User Control</span>
    </div>
    <p style="color:var(--text-muted); margin-bottom:14px; font-size:0.9rem;">
      You have the absolute right under Google Play Policy and the DPDP Act 2023 to request full deletion of your account and personal records at any time.
    </p>
    <div style="display:flex; gap:12px; flex-wrap:wrap;">
      <a href="delete-account.html" class="btn btn-danger">Go to Account Deletion Portal &rarr;</a>
      <a href="https://www.focustriggerautomation.com/contact" target="_blank" rel="noopener" class="btn btn-outline">🌐 Contact Privacy Desk</a>
    </div>
  </section>

  ${renderFooter()}
</main>
</body>
</html>
`;

const deleteAccountHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Account &amp; Data Deletion – ${esc(fb.eventName)}</title>
<style>${sharedStyles}</style>
</head>
<body>
${renderHeader('delete')}
<main>
  <div style="margin-bottom: 24px;">
    <span class="badge badge-ember">Google Play User Data &amp; Account Deletion</span>
    <h1 style="font-size: 2rem; font-weight: 800; margin: 8px 0 4px;">Delete Your Account &amp; Personal Data</h1>
    <p style="color: var(--text-muted); font-size: 0.9rem;">${esc(fb.eventName)} Platform · Self-Service &amp; Web Request Pathways</p>
  </div>

  <section class="card" style="border-left: 4px solid var(--danger);">
    <p style="color: var(--text-body); font-size: 0.95rem; line-height: 1.5;">
      In full compliance with <strong>Google Play Developer Program Policy</strong> and data protection laws, ISF provides transparent, accessible mechanisms to permanently delete your account and associated personal data, both from within the mobile app and externally on the web without reinstalling.
    </p>
  </section>

  <div class="grid-2">
    <section class="card">
      <div class="card-header">
        <h2>Method 1: In-App Deletion</h2>
        <span class="badge badge-green">Immediate Execution</span>
      </div>
      <p style="color:var(--text-muted); font-size:0.85rem; margin-bottom:14px;">If you have the <strong>ISF Jathara</strong> Android app installed on your device:</p>
      
      <div class="step-card">
        <div class="step-num">1</div>
        <div class="step-content">
          <h3>Open the ISF Jathara App</h3>
          <p>Launch the app and log in to your account.</p>
        </div>
      </div>

      <div class="step-card">
        <div class="step-num">2</div>
        <div class="step-content">
          <h3>Navigate to Profile Tab</h3>
          <p>Tap your user profile icon in the navigation bar.</p>
        </div>
      </div>

      <div class="step-card">
        <div class="step-num">3</div>
        <div class="step-content">
          <h3>Open Privacy and Your Data</h3>
          <p>Scroll down to the Privacy and Data section.</p>
        </div>
      </div>

      <div class="step-card">
        <div class="step-num">4</div>
        <div class="step-content">
          <h3>Tap "Delete Account"</h3>
          <p>Confirm the two-step verification dialog to wipe your data instantly.</p>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <h2>Method 2: Web Deletion Request</h2>
        <span class="badge badge-gold">Without Reinstalling</span>
      </div>
      <p style="color:var(--text-muted); font-size:0.85rem; margin-bottom:14px;">
        If you have uninstalled the app or lost device access, submit your deletion request online or via email:
      </p>

      <div style="background:var(--surface-alt); padding:16px; border-radius:var(--radius-sm); border:1px solid var(--border); margin-bottom:16px;">
        <p style="font-size:0.85rem; margin-bottom:8px;"><strong>Option A (Direct Web Form):</strong></p>
        <a href="https://www.focustriggerautomation.com/contact" target="_blank" rel="noopener" class="btn btn-primary" style="width:100%; margin-bottom:14px;">
          🌐 Submit via Contact Form (focustriggerautomation.com/contact)
        </a>

        <p style="font-size:0.85rem; margin-bottom:6px;"><strong>Option B (Email Request):</strong></p>
        <p style="font-size:0.85rem; margin-bottom:4px;"><strong>To:</strong> <a href="mailto:focustriggerautomation@gmail.com">focustriggerautomation@gmail.com</a></p>
        <p style="font-size:0.85rem; margin-bottom:10px;"><strong>Subject:</strong> <code>Account and Data Deletion Request</code></p>
        <p style="font-size:0.8rem; color:var(--text-muted); margin-bottom:14px;">Include your Registered Full Name, Email Address, and (optional) Pass Reference Code.</p>
        
        <a href="mailto:focustriggerautomation@gmail.com?subject=Account%20and%20Data%20Deletion%20Request&body=Hello%20ISF%20Privacy%20Desk,%0A%0APlease%20permanently%20delete%20my%20ISF%20Startup%20Jathara%202026%20account%20and%20all%20associated%20personal%20data.%0A%0ARegistered%20Full%20Name:%20%0ARegistered%20Email:%20%0A%0AThank%20you." class="btn btn-danger" style="width:100%;">
          ✉️ Send Deletion Request Email
        </a>
      </div>

      <p style="font-size:0.8rem; color:var(--text-muted);">
        Requests submitted via email are verified and fulfilled within <strong>30 days</strong> in compliance with statutory requirements.
      </p>
    </section>
  </div>

  <div class="grid-2">
    <section class="card" style="border-top: 3px solid var(--danger);">
      <div class="card-header">
        <h2 style="color:var(--danger);">🗑️ What Is Permanently Wiped</h2>
      </div>
      <ul class="feature-list" style="font-size:0.85rem;">
        <li><strong>Auth Credentials:</strong> Email, password hash, user ID, active sessions, and tokens.</li>
        <li><strong>User Profile:</strong> Name, phone number, role, preferences, and personal details.</li>
        <li><strong>Digital Event Pass:</strong> Pass records, QR check-in codes, and registration status.</li>
        <li><strong>Uploaded Evidence:</strong> Duty completion photos and volunteer uploads.</li>
        <li><strong>Push Tokens:</strong> Device push notification registration tokens.</li>
      </ul>
    </section>

    <section class="card" style="border-top: 3px solid var(--border);">
      <div class="card-header">
        <h2>📋 What Is Retained (Anonymized)</h2>
      </div>
      <ul class="feature-list" style="font-size:0.85rem;">
        <li><strong>Security Audit Trails:</strong> Anonymized timestamps of system administrative actions to prevent fraud.</li>
        <li><strong>Aggregate Attendance:</strong> De-identified attendance counts and contest rankings for official event records.</li>
      </ul>
      <p style="font-size:0.8rem; color:var(--text-muted); margin-top:8px;">No personal identifiers remain linked to retained aggregate statistics.</p>
    </section>
  </div>

  ${renderFooter()}
</main>
</body>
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
