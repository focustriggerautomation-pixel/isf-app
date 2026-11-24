import { describe, expect, it } from 'vitest';
import { PASSWORD_RULE_HINT, registerAccountInput, resetPasswordInput } from './auth';

// The live Supabase project requires lower- and upper-case letters, a digit and a symbol
// (Authentication → Password requirements). The app must ask for the same, before sending.
const register = (password: string) =>
  registerAccountInput.safeParse({
    displayName: 'Asha Rao',
    email: 'asha@example.com',
    password,
    confirmPassword: password,
  });
const reset = (password: string) =>
  resetPasswordInput.safeParse({ code: '123456', password, confirmPassword: password });

describe('password rules', () => {
  it.each(['Jathara#2026', 'aB3$efgh'])('accepts %s', (pw) => {
    expect(register(pw).success).toBe(true);
    expect(reset(pw).success).toBe(true);
  });

  it.each([
    ['too short', 'aB3$efg'],
    ['no upper-case letter', 'jathara#2026'],
    ['no lower-case letter', 'JATHARA#2026'],
    ['no digit', 'Jathara#abcd'],
    ['no symbol', 'Jathara2026x'],
  ])('rejects a password with %s, saying what is needed', (_, pw) => {
    for (const result of [register(pw), reset(pw)]) {
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe(PASSWORD_RULE_HINT);
    }
  });
});
