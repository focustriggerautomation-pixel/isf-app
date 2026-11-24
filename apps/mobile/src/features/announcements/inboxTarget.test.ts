import { existsSync } from 'fs';
import { join } from 'path';
import { ROLES } from '@isf/shared';
import { ROLE_GROUP } from '@/navigation/roles';
import { inboxTarget } from './inboxTarget';

const APP_DIR = join(__dirname, '../../../app');

/** The route file a pushed path opens: `/(desk)/task/x` → `(desk)/task/[id].tsx`, tabs included. */
function routeExists(path: string): boolean {
  const [group, ...rest] = path.replace(/\?.*$/, '').split('/').filter(Boolean);
  const candidates = (dir: string, segs: string[]): boolean => {
    if (segs.length === 0) return existsSync(join(dir, 'index.tsx'));
    const [head, ...tail] = segs;
    if (tail.length === 0 && existsSync(join(dir, `${head}.tsx`))) return true;
    if (existsSync(join(dir, head!)) && candidates(join(dir, head!), tail)) return true;
    if (tail.length === 0 && existsSync(join(dir, '[id].tsx'))) return true;
    return existsSync(join(dir, '[id]')) && candidates(join(dir, '[id]'), tail);
  };
  const base = join(APP_DIR, group!);
  return candidates(base, rest) || candidates(join(base, '(tabs)'), rest);
}

const ENTITY_TYPES = ['registration', 'task', 'assistanceRequest', 'shift', 'jury_round', null] as const;

describe('notification targets', () => {
  it.each(ROLES)('every notification a %s taps opens a screen that exists', (role) => {
    const group = ROLE_GROUP[role];
    for (const entityType of ENTITY_TYPES) {
      const target = inboxTarget({ entityType, entityId: 'abc', type: 'announcement' }, group);
      if (target) expect([entityType, target, routeExists(target)]).toEqual([entityType, target, true]);
    }
  });

  it('sends desk staff to their own shifts and task screens', () => {
    expect(inboxTarget({ entityType: 'shift', entityId: 's1', type: 'shift_reminder' }, '(desk)')).toBe(
      '/(desk)/my-shifts',
    );
    expect(inboxTarget({ entityType: 'task', entityId: 't1', type: 'task_assigned' }, '(desk)')).toBe(
      '/(desk)/task/t1',
    );
  });
});
