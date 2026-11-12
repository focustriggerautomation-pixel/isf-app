# Hosted help page (AI Help Desk, website channel)

Static page for the website channel (docs/helpdesk HDP-09 section 3; owner decision HQ-15: hosted page plus Cloudflare Turnstile). No build step.

- `index.html`, `help.js`, `help.css`: the page. All reply text is set with `textContent`.
- `config.example.js`: copy to `config.js` on the host and fill in the functions URL, event ID and Turnstile site key. `config.js` is not committed.

## How it works

1. The visitor passes one Turnstile check. The page sends the token to `POST /functions/v1/helpdesk` as `{ type: "session" }`.
2. The function checks the token with Cloudflare (`success`, and `hostname` equal to the page's host), caps new sessions per network source, and returns a 30-minute session bound to this origin.
3. Every later request sends `x-helpdesk-session`. When the session expires, the page asks for a new check and retries once.

Public answers only. No help requests and no personal lookups on the website (D-013e, HT-S18).

## Server settings

- `HELPDESK_ALLOWED_ORIGINS`: this page's exact origin, for example `https://help.example.org`.
- `HELPDESK_SESSION_SECRET`: at least 32 random characters.
- `TURNSTILE_SECRET`: the widget's secret key.
- Add the functions origin to the page's `connect-src` Content Security Policy in `index.html`.

The static fallback content for when the Help Desk is down is R-15 (phase 5).
