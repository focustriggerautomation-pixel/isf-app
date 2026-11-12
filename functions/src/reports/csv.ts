import { toIstParts } from '@isf/shared';

export type Cell = string | number | boolean | null | undefined;

const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-12-18 09:30 IST" — exports show event time, like the app (§15.4). */
export function istStamp(value: unknown): string {
  const date = value instanceof Date ? value : typeof value === 'string' && value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  const p = toIstParts(date);
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)} IST`;
}

/**
 * Quote a cell for CSV and neutralise spreadsheet formulas: a value starting
 * with = + - @ (or a tab/CR) is prefixed with an apostrophe so it is shown as
 * text, never executed, when the export is opened in a spreadsheet.
 */
export function csvCell(value: Cell): string {
  if (value === null || value === undefined) return '';
  let text = typeof value === 'string' ? value : String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) || text !== text.trim() ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(headers: readonly string[], rows: readonly (readonly Cell[])[]): string {
  // BOM so spreadsheet apps detect UTF-8 (names with non-ASCII characters).
  return '﻿' + [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
