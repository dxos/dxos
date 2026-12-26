//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Service from './Service.ts';

/** Why a call over HTTP failed. */
export const ErrorCode = Schema.Literals([
  'invalid-request',
  'unauthorized',
  'forbidden',
  'service-not-found',
  'member-not-found',
  'version-mismatch',
  'quota-exceeded',
  'rate-limited',
  'failed',
  'unavailable',
]);
export type ErrorCode = Schema.Schema.Type<typeof ErrorCode>;

const STATUS: Record<ErrorCode, number> = {
  'invalid-request': 400,
  'unauthorized': 401,
  'forbidden': 403,
  'service-not-found': 404,
  'member-not-found': 404,
  'version-mismatch': 409,
  'quota-exceeded': 429,
  'rate-limited': 429,
  'failed': 500,
  'unavailable': 503,
};

const RETRYABLE: ReadonlySet<ErrorCode> = new Set(['rate-limited', 'unavailable']);

/** Every failure, as the `error` of a failed response's body. */
export const ErrorBody = Schema.Struct({
  code: ErrorCode,
  message: Schema.String,
  retryable: Schema.Boolean,
  service: Schema.optional(Schema.String),
  member: Schema.optional(Schema.String),
});
export interface ErrorBody extends Schema.Schema.Type<typeof ErrorBody> {}

/** The semver of the interface the caller was built against. */
export const VERSION_HEADER = 'X-Service-Version';

const PREFIX = '/service/';

/** Where a member is served, under the root of whatever serves it. */
export const path = (key: string, member: string): string =>
  `${PREFIX}${encodeURIComponent(key)}/${encodeURIComponent(member)}`;

/** The contract and member a request's path names; undefined for a path of another shape. */
export const parsePath = (pathname: string): { key: string; member: string } | undefined => {
  const [key, member, ...rest] = pathname.startsWith(PREFIX) ? pathname.slice(PREFIX.length).split('/') : [];
  if (!key || !member || rest.length > 0) {
    return undefined;
  }
  try {
    return { key: decodeURIComponent(key), member: decodeURIComponent(member) };
  } catch {
    // A malformed escape names no member.
    return undefined;
  }
};

/** The response for a failure, also for one found before the endpoint, such as a bad credential. */
export const failure = (
  code: ErrorCode,
  message: string,
  subject: { readonly service?: string; readonly member?: string } = {},
): Response => {
  const error: ErrorBody = { code, message, retryable: RETRYABLE.has(code), ...subject };
  return Response.json({ error }, { status: STATUS[code] });
};

/** A method of an implementation takes everything it needs from its closure, as its contract types it. */
const isCall = (value: unknown): value is Effect.Effect<unknown, unknown> => Effect.isEffect(value);

/**
 * Serves the methods of `contract` over HTTP from an implementation of its client. The caller is not authenticated
 * here. Properties, events and streaming methods are not served.
 */
export const serve =
  <Key extends string, S extends Service.Shape>(
    contract: Service.Contract<Key, S>,
    implementation: Service.Client<S>,
  ): ((request: Request) => Effect.Effect<Response>) =>
  (request) =>
    Effect.gen(function* () {
      const target = parsePath(new URL(request.url).pathname);
      if (target?.key !== contract.key) {
        return failure('service-not-found', 'No such service is served here.', { service: target?.key });
      }
      const { member } = target;
      const subject = { service: contract.key, member };
      const method = Object.hasOwn(contract.shape.methods, member) ? contract.shape.methods[member] : undefined;
      if (!method || method.stream === true || request.method !== 'POST') {
        return failure('member-not-found', `${contract.key} serves no method ${member} by ${request.method}.`, subject);
      }
      const wanted = request.headers.get(VERSION_HEADER);
      if (wanted && !Service.satisfies(contract.version, wanted)) {
        const message = `${contract.key} is at ${contract.version}, which does not satisfy ${wanted}.`;
        return failure('version-mismatch', message, subject);
      }

      const payload = yield* Effect.tryPromise(() => request.text()).pipe(
        Effect.flatMap((text) => Effect.try(() => (text === '' ? undefined : JSON.parse(text)))),
        Effect.mapError(() => 'The body is not JSON.'),
        Effect.flatMap((body) =>
          Schema.decodeUnknownEffect(Schema.toCodecJson(method.payload))(body).pipe(Effect.mapError(String)),
        ),
        Effect.result,
      );
      if (payload._tag === 'Failure') {
        return failure('invalid-request', payload.failure, subject);
      }

      const call: unknown = Reflect.get(implementation, member);
      const result: unknown = typeof call === 'function' ? call(payload.success) : undefined;
      if (!isCall(result)) {
        return failure('failed', `${member} is not implemented.`, subject);
      }
      return yield* result.pipe(
        Effect.flatMap(Schema.encodeUnknownEffect(Schema.toCodecJson(method.success))),
        Effect.map((value) => Response.json(value ?? null)),
        Effect.catch((error) =>
          Effect.succeed(
            failure(
              error instanceof Service.NotAvailableError ? 'unavailable' : 'failed',
              error instanceof Error ? error.message : String(error),
              subject,
            ),
          ),
        ),
      );
    });
