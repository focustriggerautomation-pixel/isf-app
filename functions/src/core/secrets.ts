const encoder = new TextEncoder();

/**
 * Constant-time check of a presented secret (API key, webhook secret)
 * against the expected one. Both are hashed first, so the comparison never
 * depends on where the strings differ or how long they are. An unset
 * expected secret never matches (fail closed).
 */
export async function secretMatches(provided: string | null | undefined, expected: string): Promise<boolean> {
  if (!provided || !expected) return false;
  const [a, b] = await Promise.all(
    [provided, expected].map(async (v) => new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(v)))),
  );
  let diff = 0;
  for (let i = 0; i < a!.length; i++) diff |= a![i]! ^ b![i]!;
  return diff === 0;
}
