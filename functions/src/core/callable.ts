import type { z } from 'zod';
import type { FunctionName } from '@isf/shared';
import { AppError, invalidArgument } from './errors';
import { requireCaller, type AuthenticatedCaller } from './guards';
import { logError } from './log';
import { withTraceId } from './trace';

interface CallableContext<T> extends AuthenticatedCaller {
  data: T;
  /** The request's trace ID (see the api handler); undefined outside HTTP calls such as tests. */
  traceId?: string;
}

/** Who is calling: the user id verified from the Supabase access token, or null. */
export interface CallerIdentity {
  uid: string | null;
  traceId?: string;
}

export interface Callable<R = unknown> {
  name: FunctionName;
  run(caller: CallerIdentity, data: unknown): Promise<R>;
}

/**
 * Wraps a handler with authentication, account-status checks, zod input
 * validation and error hygiene: business errors pass through as AppError,
 * anything unexpected becomes a generic `internal` error (details only in
 * server logs, never returned to the client).
 */
export function callable<S extends z.ZodType, R>(
  name: FunctionName,
  schema: S,
  handler: (ctx: CallableContext<z.output<S>>) => Promise<R>,
): Callable<R> {
  const execute = async (identity: CallerIdentity, data: unknown): Promise<R> => {
    const caller = await requireCaller(identity.uid);
    const parsed = schema.safeParse(data ?? {});
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw invalidArgument(issue?.message ?? 'Invalid request', issue?.path.join('.') || undefined);
    }
    try {
      return await handler({ ...caller, data: parsed.data, traceId: identity.traceId });
    } catch (error) {
      if (error instanceof AppError) throw error;
      logError(`${name} failed`, { uid: caller.actor.uid, error });
      throw new AppError('internal', 'Something went wrong. Please try again.');
    }
  };
  // The trace ID stays in scope for everything the operation does, so audit rows and logs carry it.
  return { name, run: (identity, data) => withTraceId(identity.traceId, () => execute(identity, data)) };
}
