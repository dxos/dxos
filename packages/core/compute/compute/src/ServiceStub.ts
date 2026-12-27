//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';

import { BaseError } from '@dxos/errors';

import * as Service from './Service.ts';
import * as ServiceEndpoint from './ServiceEndpoint.ts';

/** The endpoint refused or failed a call; `context.code` is the {@link ServiceEndpoint.ErrorCode}, when it sent one. */
export class ResponseError extends BaseError.extend('ServiceResponseError', 'The service refused the call.') {}

export type Options = {
  /** The root that serves `/service/*`. */
  readonly url: string;
  readonly headers?: Readonly<Record<string, string>>;
  /** Reaches the endpoint another way, such as over a worker's service binding. */
  readonly fetch?: (request: Request) => Promise<Response>;
};

const FailedResponse = Schema.Struct({ error: ServiceEndpoint.ErrorBody });

/**
 * The client of a contract that a {@link ServiceEndpoint} serves: the type a consumer in the provider's own host
 * holds, with each method an HTTP call. Properties, events and streaming methods fail.
 */
export const make = <Key extends string, S extends Service.Shape>(
  contract: Service.Contract<Key, S>,
  { url, headers = {}, fetch: send = (request) => fetch(request) }: Options,
): Service.Client<S> => {
  const root = url.replace(/\/+$/, '');
  const members = new Map(
    Object.entries(contract.shape.methods).map(([name, method]) => [
      Service.tag(contract.key, 'call', name),
      { name, method },
    ]),
  );
  return Service.toStub(contract, (tag, payload) => {
    const member = members.get(tag);
    if (!member || member.method.stream === true) {
      return undefined;
    }
    const { name, method } = member;
    return Effect.gen(function* () {
      const body = yield* Schema.encodeUnknownEffect(Schema.toCodecJson(method.payload))(payload);
      const response = yield* Effect.tryPromise((signal) =>
        send(
          new Request(`${root}${ServiceEndpoint.path(contract.key, name)}`, {
            method: 'POST',
            signal,
            headers: {
              ...headers,
              'Content-Type': 'application/json',
              [ServiceEndpoint.VERSION_HEADER]: contract.version,
            },
            body: JSON.stringify(body),
          }),
        ),
      );
      const answer = yield* Effect.tryPromise((): Promise<unknown> => response.json()).pipe(Effect.option);
      if (!response.ok) {
        const failed = Option.flatMap(answer, Schema.decodeUnknownOption(FailedResponse));
        return yield* Effect.fail(
          new ResponseError({
            message: Option.match(failed, {
              onNone: () => `The service answered ${response.status}.`,
              onSome: ({ error }) => error.message,
            }),
            context: {
              status: response.status,
              ...Option.match(failed, { onNone: () => ({}), onSome: ({ error: { code } }) => ({ code }) }),
            },
          }),
        );
      }
      const value = yield* Effect.fromOption(answer);
      return yield* Schema.decodeUnknownEffect(Schema.toCodecJson(method.success))(value);
    });
  });
};
