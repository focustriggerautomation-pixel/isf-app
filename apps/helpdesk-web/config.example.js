// Copy to config.js on the host that serves this page. Nothing here is secret.
// The page's origin must be listed in HELPDESK_ALLOWED_ORIGINS, and the Turnstile widget's hostname
// must match it (the Help Desk compares them).
window.HELPDESK_CONFIG = {
  functionsUrl: 'https://<project-ref>.supabase.co/functions/v1',
  eventId: 'startup-jathara-2026',
  turnstileSiteKey: '<Turnstile site key>',
};
