/**
 * Phase 8 (HDP-31): the HDP-26 acceptance and launch checklist as data. The decision part only —
 * which boxes tick, which wait for whom, and whether the event may launch — so it can be tested.
 * Reading the evidence files and writing the report is `scripts/launch-checklist.ts`.
 *
 * Rules (HDP-26: "a box is ticked only with the evidence named next to it"):
 * - Every box is mandatory unless it is `na`, and a box is `na` only with a written justification.
 * - The four AI boxes are `na` while the AI step is off (HQ-01, CF-01) and mandatory the moment a
 *   pack switches it on, because then they are the owner's conditions for running it.
 * - `launchReady` is true only when no mandatory box is open. An `na` box can never make it true,
 *   and it can never be the reason it is false.
 */

export type LaunchSectionId = 'blockers' | 'functional' | 'nonFunctional' | 'ai';

export interface LaunchRow {
  id: string;
  item: string;
  /** Ticked: the named evidence exists and says so. */
  done: boolean;
  /** Not applicable, with the reason in `note`; never counted as a blocker. */
  na?: boolean;
  /** Role or team that has to act, for an open box. */
  owner?: string;
  /** The evidence that ticks it, or why it does not. */
  note: string;
}

export interface LaunchSection {
  id: LaunchSectionId;
  title: string;
  rows: LaunchRow[];
}

export interface LaunchVerdict {
  launchReady: boolean;
  total: number;
  done: number;
  /** Mandatory boxes still open: these block the launch. */
  open: LaunchRow[];
  /** Boxes that do not apply, each with its justification. */
  notApplicable: LaunchRow[];
}

const mandatory = (r: LaunchRow) => !r.na;

/** HDP-26: the event may launch only when every mandatory box is ticked. */
export function launchVerdict(sections: readonly LaunchSection[]): LaunchVerdict {
  const rows = sections.flatMap((s) => s.rows);
  const open = rows.filter((r) => mandatory(r) && !r.done);
  return {
    launchReady: open.length === 0,
    total: rows.length,
    done: rows.filter((r) => mandatory(r) && r.done).length,
    open,
    notApplicable: rows.filter((r) => r.na),
  };
}

/**
 * The owner-action register (HDP-26 section 5, HQ-17): one line per open box with who must act and
 * what evidence closes it, grouped by the role so each person sees their own list. Order follows
 * the checklist, so the launch blockers come first.
 */
export interface OwnerAction {
  owner: string;
  rows: { id: string; item: string; evidence: string }[];
}

export const UNASSIGNED = 'Unassigned (decide who owns this)';

export function ownerActions(sections: readonly LaunchSection[]): OwnerAction[] {
  const byOwner = new Map<string, OwnerAction>();
  for (const row of launchVerdict(sections).open) {
    const owner = row.owner?.trim() || UNASSIGNED;
    const entry = byOwner.get(owner) ?? { owner, rows: [] };
    entry.rows.push({ id: row.id, item: row.item, evidence: row.note });
    byOwner.set(owner, entry);
  }
  return [...byOwner.values()];
}

/**
 * The four AI boxes (HDP-26 section 4). While the AI step is off they do not apply and carry the
 * reason; once a pack switches it on they are ordinary mandatory boxes waiting on the owner.
 */
export function aiRows(aiEnabled: boolean, evidence: string): LaunchRow[] {
  const items: [string, string][] = [
    ['AI-01', "Owner's written amendment of D-016a / D-016c recorded"],
    ['AI-02', 'Provider agreement and privacy review'],
    ['AI-03', 'HT-L5 and AI golden tests pass; kill switch tested'],
    ['AI-04', 'Label and disclosure re-approved (CF-02)'],
  ];
  return items.map(([id, item]) =>
    aiEnabled
      ? { id, item, done: false, owner: 'Owner', note: `The AI step is switched on (${evidence}): this box applies` }
      : {
          id,
          item,
          done: false,
          na: true,
          note: `Not applicable: the AI step is off (HQ-01, CF-01; ${evidence}). It applies the moment a pack switches it on.`,
        },
  );
}
