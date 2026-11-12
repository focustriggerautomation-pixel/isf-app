/**
 * Phase 8 (HDP-31, launch): the Help Desk health board (HDP-26 N-08, HDP-21 sections 5 to 7). What
 * the on-call team sees in the app, so running the scan never needs the ops secret or curl.
 */

import type { HelpdeskMode } from './modes';

/** One scan line (HDP-21 section 6); the owner is who to call when it fails. */
export interface HelpdeskScanLine {
  area: string;
  eventId: string | null;
  status: 'PASS' | 'FAIL' | 'SKIP';
  detail: string;
  owner: string;
}

export interface HelpdeskScanRun {
  at: string;
  overall: string;
  lines: HelpdeskScanLine[];
}

export interface HelpdeskEventHealth {
  eventId: string;
  eventName: string;
  activePackVersion: number | null;
  newestRelease: { packVersion: number; status: string; errorCode: string | null } | null;
  /** The running mode (HDP-11 section 4); `normal` unless the on-call team switched it. */
  mode: HelpdeskMode;
  modeReason: string | null;
  modeSetAt: string | null;
}

export interface HelpdeskHealth {
  checkedAt: string;
  /** The newest saved scan, or null when none has run on this project yet. */
  scan: HelpdeskScanRun | null;
  scanAgeMinutes: number | null;
  /** Failure codes in the last hour, most frequent first (HDP-21 section 4). */
  failures: { code: string; count: number }[];
  events: HelpdeskEventHealth[];
}

/** Minutes after which the daily checklist should run the scan again (HDP-23 section 2). */
export const SCAN_FRESH_MINUTES = 60;
