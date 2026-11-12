/**
 * Per-request trace ID (R-11). Kept in AsyncLocalStorage so audit rows and logs pick it up
 * without passing it through every handler. Concurrent requests never share a value.
 *
 * A static import, not a top-level await: Node scripts that load this file as CommonJS (the seed
 * script through tsx) cannot use top-level await. Deno (Edge Functions) and Node both provide
 * node:async_hooks; esbuild leaves the import external.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

const als = new AsyncLocalStorage<string>();

/** Run `work` with `traceId` as the current request's trace ID (no-op when it is undefined). */
export const withTraceId = <T>(traceId: string | undefined, work: () => T): T =>
  traceId ? als.run(traceId, work) : work();

export const currentTraceId = (): string | undefined => als.getStore();
