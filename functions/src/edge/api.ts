import { AppError, HTTP_STATUS } from '../core/errors';
import { logError } from '../core/log';
import { CALLABLES } from '../index';

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type, x-trace-id',
  'access-control-expose-headers': 'x-trace-id',
  'access-control-allow-methods': 'POST, OPTIONS',
};

/** A caller-supplied trace ID is kept only if it is short and plain; otherwise a fresh one is made. */
const SAFE_TRACE_ID = /^[A-Za-z0-9._-]{8,64}$/;

const json = (status: number, body: object, traceId: string) =>
  new Response(JSON.stringify({ ...body, traceId }), {
    status,
    headers: { ...CORS_HEADERS, 'content-type': 'application/json', 'x-trace-id': traceId },
  });

const errorBody = (error: AppError) => ({
  error: { code: error.code, message: error.message, details: error.details ?? null },
});

/**
 * POST /functions/v1/api  `{ "name": "<operation>", "data": { … } }`
 *
 * The caller is identified from the Supabase access token in the
 * Authorization header (verified by Auth, never trusted from the body).
 * Success: 200 `{ "data": result }`. Failure: 4xx/5xx
 * `{ "error": { code, message, details } }` with the AppError code.
 * Every response carries a trace ID (header `x-trace-id` and body `traceId`): the
 * caller's own when it sent a valid one, else a new one. It is logged with errors.
 */
export function createApiHandler(deps: { verifyToken(jwt: string): Promise<string | null> }) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
    const sent = req.headers.get('x-trace-id') ?? '';
    const traceId = SAFE_TRACE_ID.test(sent) ? sent : crypto.randomUUID();
    if (req.method !== 'POST') return json(405, errorBody(new AppError('invalid-argument', 'Use POST.')), traceId);
    let body: { name?: unknown; data?: unknown };
    try {
      body = (await req.json()) as typeof body;
    } catch {
      return json(400, errorBody(new AppError('invalid-argument', 'Expected a JSON body.')), traceId);
    }
    const fn = typeof body.name === 'string' ? CALLABLES.get(body.name as never) : undefined;
    if (!fn) return json(404, errorBody(new AppError('not-found', 'Unknown operation.')), traceId);

    try {
      const jwt = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
      const uid = jwt ? await deps.verifyToken(jwt) : null;
      const result = await fn.run({ uid, traceId }, body.data);
      return json(200, { data: result ?? null }, traceId);
    } catch (error) {
      const appError =
        error instanceof AppError ? error : new AppError('internal', 'Something went wrong. Please try again.');
      if (!(error instanceof AppError)) logError(`${String(body.name)} failed`, { traceId, error });
      return json(HTTP_STATUS[appError.code], errorBody(appError), traceId);
    }
  };
}
