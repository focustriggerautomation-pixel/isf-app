// Hosted help page for the AI Help Desk website channel (docs/helpdesk HDP-09 section 3, HQ-15).
// One Cloudflare Turnstile check gives a 30-minute anonymous session; every request then carries
// that session from this page's origin. Public answers only. All text is set with textContent.
const cfg = window.HELPDESK_CONFIG ?? {};
const endpoint = `${cfg.functionsUrl}/helpdesk`;
const $ = (id) => document.getElementById(id);
const REASONS = [
  ['wrong', 'Wrong'],
  ['out_of_date', 'Out of date'],
  ['unclear', 'Unclear'],
  ['missing', 'Missing detail'],
  ['other', 'Other'],
];

let session = null;
let misses = 0;
let busy = false;

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const traceId = () => crypto.randomUUID().replace(/-/g, '');

async function post(body) {
  const id = traceId();
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-trace-id': id,
        ...(session ? { 'x-helpdesk-session': session } : {}),
      },
      body: JSON.stringify({ ...body, eventId: cfg.eventId }),
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, json: json ?? { outcome: 'error', traceId: id } };
  } catch {
    return { status: 0, json: { outcome: 'error', traceId: id } };
  }
}

// Turnstile tokens are single use: each new session needs a fresh one.
let waitingForToken = null;
function freshBotToken() {
  return new Promise((resolve) => {
    waitingForToken = resolve;
    $('check').hidden = false;
    window.turnstile.reset('#turnstile');
  });
}
/** 'ok', 'refused' (bot check or limits), or 'down' (the Help Desk could not be reached). */
async function startSession(botToken) {
  const { status, json } = await post({ type: 'session', botToken });
  if (status === 200 && json.sessionToken) {
    session = json.sessionToken;
    return 'ok';
  }
  return status === 0 || status >= 500 ? 'down' : 'refused';
}

/** Sends one action; renews an expired session once (new Turnstile check), then retries. */
async function send(body, question) {
  if (busy) return;
  busy = true;
  $('ask').querySelector('button').disabled = true;
  try {
    if (question) $('log').append(el('p', 'you', question));
    let r = await post(body);
    if (r.status === 401) {
      session = null;
      if ((await startSession(await freshBotToken())) === 'ok') r = await post(body);
    }
    if (body.type === 'ask' || body.type === 'choose') misses = r.json.outcome === 'not_found' ? misses + 1 : 0;
    render(r.json);
  } finally {
    busy = false;
    $('ask').querySelector('button').disabled = false;
  }
}

function render(reply) {
  const log = $('log');
  if (reply.outcome === 'feedback_recorded') return;
  if (reply.safety) {
    const box = el('div', 'safety');
    box.setAttribute('role', 'alert');
    for (const line of [
      reply.safety.route,
      reply.safety.guidance,
      ...(reply.safety.contacts ?? []).map((c) => [c.label, c.phone, c.email].filter(Boolean).join(' ')),
    ]) {
      if (line) box.append(el('p', null, line));
    }
    log.append(box);
  }
  const card = el('div', reply.outcome === 'error' ? 'bot error' : 'bot');
  card.append(el('p', null, reply.text || 'The help desk is not available right now. Please try again shortly.'));
  if (reply.source?.asOf) {
    const when = new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(reply.source.asOf));
    card.append(el('p', 'muted small', `As of ${when}`));
  }
  if (reply.secretWarning) card.append(el('p', 'warning', reply.secretWarning));
  if (reply.outcome === 'error' && reply.traceId) card.append(el('p', 'muted small', `Reference: ${reply.traceId}`));
  if (reply.outcome === 'error') showFallback();

  const options = [
    ...(reply.choices ?? []).map((c) => ({ label: c.label, body: { type: 'choose', answerId: c.id, misses } })),
    ...(reply.suggestions ?? []).map((s) => ({ label: s.label, body: { type: 'ask', message: s.label, misses } })),
  ];
  if (options.length) {
    const row = el('div', 'options');
    for (const o of options) {
      const b = el('button', 'option', o.label);
      b.type = 'button';
      b.addEventListener('click', () => send({ ...o.body, misses }, o.label));
      row.append(b);
    }
    card.append(row);
  }
  if (reply.outcome === 'answer' && reply.answerId) card.append(feedback(reply.answerId));
  log.append(card);
  card.scrollIntoView({ behavior: 'smooth', block: 'end' });
}

// Static fallback (HD-20, R-15): published with this page, so it works when the Help Desk is down.
let fallbackShown = false;
async function showFallback() {
  if (fallbackShown) return;
  fallbackShown = true;
  let fb;
  try {
    fb = await (await fetch('fallback.json', { cache: 'no-cache' })).json();
  } catch {
    return;
  }
  const box = el('div', 'bot');
  box.append(el('p', null, 'While the help desk is unavailable:'));
  if (fb.safetyRoute || fb.emergencyGuidance) {
    const safety = el('div', 'safety');
    safety.setAttribute('role', 'alert');
    for (const line of [fb.safetyRoute, fb.emergencyGuidance]) if (line) safety.append(el('p', null, line));
    box.append(safety);
  }
  for (const c of fb.contacts ?? []) {
    box.append(el('p', null, [c.label, c.phone, c.email, c.hours && `(${c.hours})`].filter(Boolean).join(' · ')));
  }
  if (fb.answers?.length) {
    const link = el('a', null, 'Common questions and contacts');
    link.href = '../';
    const p = el('p', 'small');
    p.append(link);
    box.append(p);
  }
  $('log').append(box);
}

function feedback(answerId) {
  const wrap = el('div', 'feedback');
  const open = el('button', 'link', 'Report a problem with this answer');
  open.type = 'button';
  open.addEventListener('click', () => {
    wrap.replaceChildren(el('span', 'muted small', 'What is wrong? '));
    for (const [reason, label] of REASONS) {
      const b = el('button', 'chip', label);
      b.type = 'button';
      b.addEventListener('click', async () => {
        await send({ type: 'feedback', answerId, reason }, null);
        wrap.replaceChildren(el('span', 'muted small', 'Thank you. We will check this answer.'));
      });
      wrap.append(b);
    }
  });
  wrap.append(open);
  return wrap;
}

$('ask').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('message');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  send({ type: 'ask', message: text, misses }, text);
});

// Turnstile calls this once its script has loaded (render=explicit&onload=onTurnstileLoad).
window.onTurnstileLoad = () => {
  window.turnstile.render('#turnstile', {
    sitekey: cfg.turnstileSiteKey,
    callback: async (token) => {
      $('check').hidden = true;
      if (waitingForToken) {
        const resolve = waitingForToken;
        waitingForToken = null;
        resolve(token);
        return;
      }
      const started = await startSession(token);
      if (started === 'ok') {
        $('ask').hidden = false;
        await send({ type: 'start' }, null);
        $('message').focus();
      } else {
        render({
          outcome: 'error',
          text:
            started === 'down'
              ? 'The help desk is not available right now. Please try again later.'
              : 'The security check did not pass. Please reload the page and try again.',
        });
      }
    },
  });
};
const s = document.createElement('script');
s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad';
s.async = true;
document.head.append(s);
