//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import * as HttpClientResponse from 'effect/http/HttpClientResponse';
import * as Schedule from 'effect/Schedule';
import * as Schema from 'effect/Schema';

import { withAuthorization } from '@dxos/compute-runtime';

import { JmapApiError } from '../../errors.ts';
import { JmapCredentials } from '../../services/jmap-credentials.ts';
import { MethodError, Response, Session } from './types.ts';

/** Shared per-attempt timeout/retry policy for JMAP HTTP requests (session, batched API, blob download). */
export const REQUEST_TIMEOUT = '10 seconds';
export const REQUEST_RETRY = Schedule.exponential(1_000).pipe(Schedule.upTo({ times: 3 }));

// Retry transient failures (network, 5xx, timeout) but not 4xx — a bad host/token or malformed
// request will fail identically on retry, so retrying only adds latency.
export const shouldRetry = (error: unknown): boolean =>
  !(error instanceof JmapApiError && error.status !== undefined && error.status >= 400 && error.status < 500);

/** Capability set for read/write mail requests. */
export const MAIL_CAPABILITIES = ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'] as const;
/** Capability set including submission, required to send mail. */
export const SUBMISSION_CAPABILITIES = [...MAIL_CAPABILITIES, 'urn:ietf:params:jmap:submission'] as const;

/** JMAP Contacts capability (RFC 9610). */
export const CONTACTS_CAPABILITY = 'urn:ietf:params:jmap:contacts';
/** JMAP Calendars capability (draft-ietf-jmap-calendars). */
export const CALENDARS_CAPABILITY = 'urn:ietf:params:jmap:calendars';
/** Capability set for contacts requests; requested only by calls that read contacts. */
export const CONTACTS_CAPABILITIES = ['urn:ietf:params:jmap:core', CONTACTS_CAPABILITY] as const;
/** Capability set for calendar requests; requested only by calls that read calendars. */
export const CALENDARS_CAPABILITIES = ['urn:ietf:params:jmap:core', CALENDARS_CAPABILITY] as const;

/**
 * The account a session grants for `capability`, or undefined when the token does not grant it. A
 * server lists a capability in `capabilities` and its primary account in `primaryAccounts`; a scoped
 * token omits both, so either missing means "not permitted".
 */
export const accountFor = (session: Session, capability: string): string | undefined => {
  if (session.capabilities && !(capability in session.capabilities)) {
    return undefined;
  }
  return session.primaryAccounts[capability];
};

/** A single `[methodName, args, callId]` invocation in a batched request. */
export type MethodCall = readonly [string, unknown, string];

/** A batched JMAP API request body (RFC 8620 §3.3). */
export type RequestBody = {
  readonly using: readonly string[];
  readonly methodCalls: readonly MethodCall[];
};

/**
 * Discovers the JMAP session: `GET https://${host}/.well-known/jmap` (the well-known URL
 * 302-redirects to the session resource, which `fetch` follows). Yields `apiUrl` +
 * `primaryAccounts`. Tracer disabled (Effect + CORS: https://github.com/Effect-TS/effect/issues/4568).
 */
export const getSession: Effect.Effect<Session, JmapApiError, HttpClient.HttpClient | JmapCredentials> = Effect.gen(
  function* () {
    const { host, token } = yield* JmapCredentials;
    const httpClient = yield* HttpClient.HttpClient.pipe(Effect.map(withAuthorization(token, 'Bearer')));
    const httpClientWithTracerDisabled = httpClient.pipe(
      HttpClient.transformResponse(Effect.provideService(HttpClient.TracerDisabledWhen, () => true)),
    );

    return yield* HttpClientRequest.get(`https://${host}/.well-known/jmap`).pipe(
      HttpClientRequest.setHeader('accept', 'application/json'),
      httpClientWithTracerDisabled.execute,
      Effect.flatMap(decodeJsonOrFail(Session)),
      Effect.timeout(REQUEST_TIMEOUT),
      Effect.retry({ schedule: REQUEST_RETRY, while: shouldRetry }),
      Effect.scoped,
      Effect.withSpan('JmapGetSession'),
      Effect.mapError(asJmapApiError),
    );
  },
);

/**
 * Issues a batched JMAP API request (single POST to the session `apiUrl`) and decodes the response
 * envelope. Read requests retry on transient failure; pass `{ retry: false }` for non-idempotent
 * writes (draft create + submission) so a retry can't double-send.
 */
export const jmapRequest = (
  apiUrl: string,
  body: RequestBody,
  options: { retry?: boolean } = {},
): Effect.Effect<Response, JmapApiError, HttpClient.HttpClient | JmapCredentials> =>
  Effect.gen(function* () {
    const { token } = yield* JmapCredentials;
    const httpClient = yield* HttpClient.HttpClient.pipe(Effect.map(withAuthorization(token, 'Bearer')));
    const httpClientWithTracerDisabled = httpClient.pipe(
      HttpClient.transformResponse(Effect.provideService(HttpClient.TracerDisabledWhen, () => true)),
    );

    const executed = HttpClientRequest.post(apiUrl).pipe(
      HttpClientRequest.setHeader('accept', 'application/json'),
      HttpClientRequest.bodyJsonUnsafe(body),
      httpClientWithTracerDisabled.execute,
      Effect.flatMap(decodeJsonOrFail(Response)),
      Effect.timeout(REQUEST_TIMEOUT),
    );

    return yield* (
      options.retry === false ? executed : executed.pipe(Effect.retry({ schedule: REQUEST_RETRY, while: shouldRetry }))
    ).pipe(Effect.scoped, Effect.withSpan('JmapApiRequest'), Effect.mapError(asJmapApiError));
  });

/**
 * Extracts and decodes the result for a given `callId` from a response envelope. A method-level
 * `["error", …]` response (or a decode failure) becomes a typed {@link JmapApiError}.
 */
export const getMethodResponse = <A, I, R>(
  response: Response,
  callId: string,
  schema: Schema.Codec<A, I, R>,
): Effect.Effect<A, JmapApiError, R> => {
  const entry = response.methodResponses.find((methodResponse) => methodResponse[2] === callId);
  if (!entry) {
    return Effect.fail(new JmapApiError(undefined, `No method response for call ${callId}.`));
  }

  const [name, args] = entry;
  if (name === 'error') {
    return Schema.decodeUnknownEffect(MethodError)(args).pipe(
      Effect.matchEffect({
        onFailure: () => Effect.fail(new JmapApiError(undefined, `JMAP method error (${callId}).`)),
        onSuccess: (error) => Effect.fail(new JmapApiError(undefined, error.description ?? error.type, error.type)),
      }),
    );
  }

  return Schema.decodeUnknownEffect(schema)(args).pipe(Effect.mapError(asJmapApiError));
};

/** Decodes a 2xx JSON body against `schema`; a >=400 status fails with the (truncated) body text. */
const decodeJsonOrFail =
  <A, I, R>(schema: Schema.Codec<A, I, R>) =>
  (response: HttpClientResponse.HttpClientResponse): Effect.Effect<A, JmapApiError, R> =>
    Effect.gen(function* () {
      if (response.status >= 400) {
        const body = yield* response.text;
        return yield* Effect.fail(new JmapApiError(response.status, truncate(body)));
      }
      return yield* HttpClientResponse.schemaBodyJson(schema)(response);
    }).pipe(Effect.mapError(asJmapApiError));

/** Collapses transport/decode failures (HttpClientError, ParseError, timeout) into a typed JmapApiError. */
const asJmapApiError = (error: unknown): JmapApiError =>
  error instanceof JmapApiError
    ? error
    : new JmapApiError(undefined, error instanceof Error ? error.message : String(error));

const truncate = (text: string, max = 500): string => (text.length > max ? `${text.slice(0, max)}…` : text);
