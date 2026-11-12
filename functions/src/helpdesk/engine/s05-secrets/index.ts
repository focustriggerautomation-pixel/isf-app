/**
 * S5 secrets (G-IN-04, D-014f). Spots passwords, one-time codes and card-like numbers, removes them
 * from the text before any later stage sees it, and asks for a warning. Nothing is stored or
 * repeated: the Help Desk never writes message text anywhere.
 */
export interface SecretsResult {
  found: boolean;
  /** The message with suspected secrets removed. */
  text: string;
}

const PATTERNS: RegExp[] = [
  // "otp 123456", "my code is 4821", "pin: 9911" — only when a digit follows, so "dress code" is untouched
  /\b(otp|one[\s-]?time\s?(password|code)|verification\s?code|code|pin|passcode)\b(\s*(is|was|=|:|-))?\s*\S*\d\S*/gi,
  // "password is hunter2", "pwd: x" — needs "is", "=" or ":" so "reset my password" is untouched
  /\b(password|passwd|pwd)\s*(is|was|=|:)\s*\S+/gi,
  // Card-like numbers: 13 to 19 digits, optionally grouped
  /\b(?:\d[ -]?){12,18}\d\b/g,
  // A bare 4 to 8 digit code on its own
  /^\s*\d{4,8}\s*$/g,
];

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

export function stripSecrets(text: string): SecretsResult {
  let out = text;
  for (const p of PATTERNS) out = out.replace(p, ' ');
  out = squash(out);
  return { found: out !== squash(text), text: out };
}
