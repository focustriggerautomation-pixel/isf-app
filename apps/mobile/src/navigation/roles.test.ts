import { existsSync } from 'fs';
import { join } from 'path';
import { ROLES } from '@isf/shared';
import { ROLE_GROUP, ROLE_TABS, roleHome } from './roles';

const APP_DIR = join(__dirname, '../../app');

describe('role navigation', () => {
  it.each(ROLES)('gives %s a route group with existing tab screens', (role) => {
    const group = ROLE_GROUP[role];
    expect(existsSync(join(APP_DIR, group, '_layout.tsx'))).toBe(true);
    expect(ROLE_TABS[role].length).toBeGreaterThanOrEqual(3);
    expect(ROLE_TABS[role].length).toBeLessThanOrEqual(5);
    for (const tab of ROLE_TABS[role]) {
      expect(existsSync(join(APP_DIR, group, '(tabs)', `${tab.name}.tsx`))).toBe(true);
    }
  });

  it('maps each role to its own group, except startups and speakers, who share the visitor group (R-08)', () => {
    const own = ROLES.filter((r) => !['startup', 'speaker'].includes(r));
    expect(new Set(own.map((r) => ROLE_GROUP[r])).size).toBe(own.length);
    expect([ROLE_GROUP.startup, ROLE_GROUP.speaker]).toEqual(['(visitor)', '(visitor)']);
    expect(ROLE_GROUP.jury).toBe('(jury)');
  });

  it('speakers get schedule, help and profile only; startups get the visitor tabs', () => {
    expect(roleHome('speaker')).toBe('/(visitor)/schedule');
    expect(ROLE_TABS.speaker.map((t) => t.name)).toEqual(['schedule', 'help', 'profile']);
    expect(ROLE_TABS.startup.map((t) => t.name)).toEqual(ROLE_TABS.visitor.map((t) => t.name));
    expect(roleHome('jury')).toBe('/(jury)/evaluate');
  });

  it('sends each role to its first tab', () => {
    expect(roleHome('visitor')).toBe('/(visitor)/home');
    expect(roleHome('desk')).toBe('/(desk)/scan');
    expect(roleHome('super_admin')).toBe('/(admin)/dashboard');
  });
});
