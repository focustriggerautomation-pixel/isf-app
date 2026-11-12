/**
 * WhatsApp OTP verification (OS-35, HDP-09 section 4.4, HQ-26). Anyone may use WhatsApp after a
 * one-time code check; the code proves control of the number and slows bots. It does not link the
 * number to any registration. The verified session lasts for the event days only (owner, 7 Nov 2026).
 * Pure rules: the caller stores the session and sends the messages.
 */
import type { WaSession } from '../../types';

export const OTP_RULES = {
  codeValidMs: 5 * 60_000,
  maxSendsPerHour: 3,
  maxWrongTries: 5,
  lockoutMs: 30 * 60_000,
  /** HD-27 (approved 7 Nov 2026): default daily cap per number; WHATSAPP_OTP_MAX_PER_DAY overrides. */
  maxSendsPerDay: 6,
  /** HD-27: default global cap so a flood of numbers cannot run up cost (TH-13); WHATSAPP_OTP_MAX_GLOBAL_PER_HOUR overrides. */
  maxGlobalSendsPerHour: 500,
} as const;

export const emptySession = (numberHash: string): WaSession => ({
  numberHash,
  verifiedUntil: null,
  otpHash: null,
  otpExpiresAt: null,
  otpAttempts: 0,
  sendsWindowStart: null,
  sendsInWindow: 0,
  sendsDay: null,
  sendsToday: 0,
  lockoutUntil: null,
});

const t = (v: string | null) => (v ? Date.parse(v) : 0);

export const isVerified = (s: WaSession, now: Date) => t(s.verifiedUntil) > now.getTime();
export const isLocked = (s: WaSession, now: Date) => t(s.lockoutUntil) > now.getTime();
export const hasPendingCode = (s: WaSession, now: Date) => !!s.otpHash && t(s.otpExpiresAt) > now.getTime();
export const looksLikeCode = (text: string | null) => !!text && /^\s*\d{6}\s*$/.test(text);

/** Whether a new code may be sent to this number now (per-number limits; the global cap is checked by the caller). */
export function canSendCode(s: WaSession, now: Date, maxPerDay: number = OTP_RULES.maxSendsPerDay): boolean {
  const hourAgo = now.getTime() - 3_600_000;
  const inWindow = t(s.sendsWindowStart) > hourAgo ? s.sendsInWindow : 0;
  const today = now.toISOString().slice(0, 10);
  const todayCount = s.sendsDay === today ? s.sendsToday : 0;
  return inWindow < OTP_RULES.maxSendsPerHour && todayCount < maxPerDay;
}

export function withCodeSent(s: WaSession, codeHash: string, now: Date): WaSession {
  const hourAgo = now.getTime() - 3_600_000;
  const fresh = t(s.sendsWindowStart) <= hourAgo;
  const today = now.toISOString().slice(0, 10);
  return {
    ...s,
    otpHash: codeHash,
    otpExpiresAt: new Date(now.getTime() + OTP_RULES.codeValidMs).toISOString(),
    otpAttempts: 0,
    sendsWindowStart: fresh ? now.toISOString() : s.sendsWindowStart,
    sendsInWindow: fresh ? 1 : s.sendsInWindow + 1,
    sendsDay: today,
    sendsToday: s.sendsDay === today ? s.sendsToday + 1 : 1,
  };
}

export function withCodeChecked(
  s: WaSession,
  correct: boolean,
  verifiedUntil: Date,
  now: Date,
): { session: WaSession; result: 'verified' | 'wrong' | 'locked' } {
  if (correct) {
    return {
      session: { ...s, verifiedUntil: verifiedUntil.toISOString(), otpHash: null, otpExpiresAt: null, otpAttempts: 0 },
      result: 'verified',
    };
  }
  const attempts = s.otpAttempts + 1;
  if (attempts >= OTP_RULES.maxWrongTries) {
    return {
      session: {
        ...s,
        otpHash: null,
        otpExpiresAt: null,
        otpAttempts: 0,
        lockoutUntil: new Date(now.getTime() + OTP_RULES.lockoutMs).toISOString(),
      },
      result: 'locked',
    };
  }
  return { session: { ...s, otpAttempts: attempts }, result: 'wrong' };
}

function zoneOffsetMinutes(at: Date, timeZone: string): number {
  const name =
    new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
  const m = /GMT([+-])(\d{1,2}):?(\d{2})?/.exec(name);
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0;
}

/**
 * "Event days only": verified until the end of the event's last day in its own timezone. After the
 * event has ended, a new verification lasts 24 hours.
 */
export function sessionEnd(endDate: string, timeZone: string, now: Date): Date {
  const noonUtc = new Date(`${endDate}T12:00:00Z`);
  const end = new Date(Date.parse(`${endDate}T23:59:59.999Z`) - zoneOffsetMinutes(noonUtc, timeZone) * 60_000);
  return end.getTime() > now.getTime() ? end : new Date(now.getTime() + 24 * 3_600_000);
}
