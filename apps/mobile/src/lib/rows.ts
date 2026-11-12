/** Small helpers for mapping database rows (snake_case, ISO strings) to app models. */
export type Row = Record<string, unknown>;

/** A timestamp column as an ISO string (null when empty). */
export const iso = (v: unknown): string | null => {
  if (typeof v !== 'string' || !v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

/** A non-empty string or null. */
export const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

/** An array column as strings. */
export const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
