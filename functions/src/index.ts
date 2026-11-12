/**
 * Trusted backend entry point. Every privileged or multi-step write in the
 * platform is implemented in one of these modules (§6.2, §14.1) and reached
 * through the `api` Edge Function by name.
 */
import type { FunctionName } from '@isf/shared';
import type { Callable } from './core/callable';
import * as assignments from './assignments';
import * as checkin from './checkin';
import * as content from './content';
import * as events from './events';
import * as privacy from './privacy';
import * as jury from './jury';
import * as registrations from './registrations';
import * as reports from './reports';
import * as roles from './roles';
import * as tasks from './tasks';
import * as whatsapp from './whatsapp';

const modules = [roles, registrations, checkin, assignments, tasks, content, reports, jury, whatsapp, events, privacy];

/** Callable operations by name (a name maps to exactly one handler). */
export const CALLABLES: ReadonlyMap<FunctionName, Callable> = new Map(
  modules
    .flatMap((m) => Object.values(m))
    .filter((v): v is Callable => typeof v === 'object' && v !== null && 'run' in v && 'name' in v)
    .map((c) => [c.name, c]),
);
