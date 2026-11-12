import { currentTraceId } from './trace';

/** Structured server log line (Edge Function logs in the Supabase dashboard). */
export function logError(message: string, context: Record<string, unknown> = {}): void {
  const error =
    context.error instanceof Error ? { name: context.error.name, message: context.error.message } : context.error;
  console.error(JSON.stringify({ level: 'error', message, traceId: currentTraceId(), ...context, error }));
}
