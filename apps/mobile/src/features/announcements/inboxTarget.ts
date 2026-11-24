import type { InboxItemModel } from './inboxRepository';

/** Groups with a task detail screen (staff who can be assigned or supervise tasks). */
const TASK_GROUPS = ['(admin)', '(faculty)', '(lead)', '(volunteer)', '(desk)'];
/** Each group's own shifts screen; other roles are never given shifts. */
const SHIFT_SCREENS: Record<string, string> = {
  '(volunteer)': '/(volunteer)/shifts',
  '(lead)': '/(lead)/shifts',
  '(desk)': '/(desk)/my-shifts',
};

/** Where a notification leads, per role group (details are always re-read from the database). */
export function inboxTarget(
  item: Pick<InboxItemModel, 'entityType' | 'entityId' | 'type'>,
  group: string,
): string | null {
  switch (item.entityType) {
    case 'registration':
      return group === '(admin)'
        ? `/(admin)/registration/${item.entityId}`
        : group === '(visitor)'
          ? '/(visitor)/home'
          : null;
    case 'task':
      return item.entityId && TASK_GROUPS.includes(group) ? `/${group}/task/${item.entityId}` : null;
    case 'assistanceRequest':
      return group === '(visitor)'
        ? '/(visitor)/help'
        : group === '(volunteer)'
          ? '/(volunteer)/visitors'
          : group === '(desk)'
            ? '/(desk)/assist'
            : null;
    case 'shift':
      return SHIFT_SCREENS[group] ?? null;
    case 'jury_round':
      return !item.entityId
        ? null
        : group === '(jury)'
          ? `/(jury)/round/${item.entityId}`
          : group === '(admin)'
            ? `/(admin)/jury/${item.entityId}`
            : null;
    default:
      return item.type === 'announcement' || item.type === 'schedule_changed' ? `/${group}/announcements` : null;
  }
}
