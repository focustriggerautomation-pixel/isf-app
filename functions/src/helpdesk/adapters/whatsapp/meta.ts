/**
 * Meta WhatsApp Cloud API formats (HDP-09 section 4.2): webhook signature, incoming messages, and the
 * messages we send (text, interactive list, authentication template with the one-time code).
 * Checked against Meta's examples on 7 Nov 2026; confirm on the real number when it exists (HQ-14).
 */
import { hmacSha256Hex, safeEqual } from '../../pack/crypto';

/** X-Hub-Signature-256: `sha256=<hex HMAC of the raw body with the App Secret>` (HT-S01). */
export async function signatureValid(rawBody: string, header: string | null, appSecret: string): Promise<boolean> {
  if (!header || !appSecret) return false;
  return safeEqual(header.toLowerCase(), `sha256=${await hmacSha256Hex(appSecret, rawBody)}`);
}

export interface IncomingMessage {
  id: string;
  from: string;
  /** Typed text, or the id of a list row the person picked. */
  text: string | null;
  choiceId: string | null;
}

export interface ParsedWebhook {
  messages: IncomingMessage[];
  statuses: string[];
}

/** Text and list replies only; other message types (images, voice) are answered with the same reply as an unmatched text. */
export function parseWebhook(json: unknown): ParsedWebhook {
  const out: ParsedWebhook = { messages: [], statuses: [] };
  const entries = (json as { entry?: unknown[] })?.entry;
  if (!Array.isArray(entries)) return out;
  for (const entry of entries) {
    for (const change of ((entry as { changes?: unknown[] }).changes ?? []) as {
      field?: string;
      value?: Record<string, unknown>;
    }[]) {
      if (change.field !== 'messages' || !change.value) continue;
      for (const m of (change.value.messages ?? []) as Record<string, unknown>[]) {
        if (typeof m.id !== 'string' || typeof m.from !== 'string') continue;
        const interactive = m.interactive as
          { list_reply?: { id?: string }; button_reply?: { id?: string } } | undefined;
        const choice = interactive?.list_reply?.id ?? interactive?.button_reply?.id ?? null;
        const text = m.type === 'text' ? ((m.text as { body?: string } | undefined)?.body ?? '') : null;
        out.messages.push({ id: m.id, from: m.from, text, choiceId: typeof choice === 'string' ? choice : null });
      }
      for (const s of (change.value.statuses ?? []) as { status?: string }[]) {
        if (typeof s.status === 'string') out.statuses.push(s.status);
      }
    }
  }
  return out;
}

export type OutgoingMessage =
  | { type: 'text'; text: { body: string; preview_url: false } }
  | {
      type: 'interactive';
      interactive: {
        type: 'list';
        body: { text: string };
        action: { button: string; sections: { rows: { id: string; title: string; description?: string }[] }[] };
      };
    }
  | {
      type: 'template';
      template: {
        name: string;
        language: { code: string };
        components: { type: string; sub_type?: string; index?: string; parameters: { type: 'text'; text: string }[] }[];
      };
    };

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export const textMessage = (body: string): OutgoingMessage => ({
  type: 'text',
  text: { body: cut(body, 4096), preview_url: false },
});

/** At most 10 rows; titles 24 and descriptions 72 characters (Meta limits). */
export function listMessage(body: string, button: string, rows: { id: string; label: string }[]): OutgoingMessage {
  return {
    type: 'interactive',
    interactive: {
      type: 'list',
      body: { text: cut(body, 4096) },
      action: {
        button: cut(button, 20),
        sections: [
          {
            rows: rows.slice(0, 10).map((r) => ({
              id: cut(r.id, 200),
              title: cut(r.label, 24),
              ...(r.label.length > 24 ? { description: cut(r.label, 72) } : {}),
            })),
          },
        ],
      },
    },
  };
}

/** Authentication template carrying the code in the body and the copy-code button (HQ-26). */
export const otpTemplate = (name: string, language: string, code: string): OutgoingMessage => ({
  type: 'template',
  template: {
    name,
    language: { code: language },
    components: [
      { type: 'body', parameters: [{ type: 'text', text: code }] },
      { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
    ],
  },
});

export type SendResult = { ok: true } | { ok: false; retry: boolean; status: number };

export interface GraphClient {
  send(to: string, message: OutgoingMessage): Promise<SendResult>;
}

/** POST https://graph.facebook.com/{version}/{phone number id}/messages with the access token. */
export function graphClient(cfg: {
  accessToken: string;
  phoneNumberId: string;
  version: string;
  fetch?: typeof fetch;
}): GraphClient {
  const f = cfg.fetch ?? fetch;
  return {
    async send(to, message) {
      try {
        const res = await f(`https://graph.facebook.com/${cfg.version}/${cfg.phoneNumberId}/messages`, {
          method: 'POST',
          headers: { authorization: `Bearer ${cfg.accessToken}`, 'content-type': 'application/json' },
          body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, ...message }),
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok) return { ok: true };
        return { ok: false, retry: res.status === 429 || res.status >= 500, status: res.status };
      } catch {
        return { ok: false, retry: true, status: 0 };
      }
    },
  };
}
