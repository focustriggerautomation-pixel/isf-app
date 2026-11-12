import {
  canSearchRegistrations,
  FUNCTION_NAMES,
  searchRegistrationsInput,
  type SearchRegistrationsResponse,
} from '@isf/shared';
import { callable } from '../core/callable';
import { db } from '../core/db';
import { permissionDenied } from '../core/errors';
import { DESK_VIEW_SELECT, deskView, type DeskViewRow } from './view';

/** Escape LIKE wildcards so a typed `%` or `_` matches literally. */
const likePrefix = (s: string) => `${s.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** Desk lookup by reference code or name prefix, returning minimised views (§3.4). */
export const searchRegistrations = callable(
  FUNCTION_NAMES.searchRegistrations,
  searchRegistrationsInput,
  async ({ actor, data }) => {
    if (!canSearchRegistrations(actor)) throw permissionDenied();
    const q = data.query.trim();
    let rows: DeskViewRow[] = [];
    if (/^ISF26-/i.test(q)) {
      rows = await db().query<DeskViewRow>(`${DESK_VIEW_SELECT} where r.reference_code = $1 limit 1`, [
        q.toUpperCase(),
      ]);
    }
    if (rows.length === 0) {
      rows = await db().query<DeskViewRow>(
        `${DESK_VIEW_SELECT} where r.full_name_lower like $1 order by r.full_name_lower limit 20`,
        [likePrefix(q.toLowerCase())],
      );
    }
    return { results: rows.map(deskView) } satisfies SearchRegistrationsResponse;
  },
);
