//
// Copyright 2026 DXOS.org
//

import type * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';

import { proxyFetchLegacy } from '@dxos/edge-client';
import { BaseError } from '@dxos/errors';

/** A request failed, timed out, or answered with something other than what was asked for. */
export class RequestError extends BaseError.extend('ModelContextProtocolRequestError', 'The request failed.') {}

/** Defaults to EDGE's CORS proxy, since most remote servers answer no browser origin. */
export type Transport = (target: URL, init: RequestInit) => Promise<Response>;

export const defaultTransport: Transport = proxyFetchLegacy;

/** Sends one request, aborted when `timeout` passes. */
export const send = (
  transport: Transport,
  target: URL,
  init: RequestInit,
  timeout: Duration.Input,
): Effect.Effect<Response, RequestError> =>
  Effect.tryPromise({
    try: (signal) => transport(target, { ...init, signal }),
    catch: (cause) => new RequestError({ message: `No answer from ${target.host}.`, cause }),
  }).pipe(
    Effect.timeoutOrElse({
      duration: timeout,
      orElse: () => Effect.fail(new RequestError({ message: `${target.host} did not answer in time.` })),
    }),
  );

/** Reads an answer's body as JSON, failing on a status other than 2xx. */
export const readJson = (response: Response, target: URL): Effect.Effect<unknown, RequestError> =>
  Effect.tryPromise({
    try: async () => {
      if (!response.ok) {
        throw new Error(`${target.host} answered ${response.status}.`);
      }
      const body: unknown = await response.json();
      return body;
    },
    catch: (cause) => new RequestError({ message: `Unreadable answer from ${target.host}.`, cause }),
  });

/** Fetches JSON with a GET. */
export const getJson = (
  transport: Transport,
  target: URL,
  timeout: Duration.Input,
): Effect.Effect<unknown, RequestError> =>
  Effect.flatMap(
    send(transport, target, { method: 'GET', headers: { accept: 'application/json' } }, timeout),
    (response) => readJson(response, target),
  );

export const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const stringOf = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);
