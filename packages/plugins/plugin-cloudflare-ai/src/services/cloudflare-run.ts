//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Redacted from 'effect/Redacted';
import * as Schema from 'effect/Schema';

import { proxyFetchLegacy } from '@dxos/edge-client';
import { BaseError } from '@dxos/errors';

import { CLOUDFLARE_API_URL } from '../constants.ts';

/** Cloudflare refused the request or answered with nothing usable; the message is Cloudflare's own where it gave one. */
export class CloudflareRunError extends BaseError.extend('CloudflareRunError', 'The Cloudflare AI run failed.') {}

const ApiErrors = Schema.optional(
  Schema.Array(Schema.Struct({ message: Schema.String, code: Schema.optional(Schema.Number) })),
);

/** The parts of an `ai/run` response that are read. */
const RunResponse = Schema.Struct({
  errors: ApiErrors,
  result: Schema.optional(
    Schema.Struct({
      video: Schema.optional(Schema.String),
      // A third-party model's run answers through AI Gateway, which nests the output under its own state.
      result: Schema.optional(Schema.Struct({ video: Schema.optional(Schema.String) })),
    }),
  ),
});

/** The parts of an `accounts` response that are read. */
const AccountsResponse = Schema.Struct({
  errors: ApiErrors,
  result: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String }))),
});

/** Defaults to EDGE's proxy, since Cloudflare's API answers no browser origin. */
export type Transport = (target: URL, init: RequestInit) => Promise<Response>;

type Call<S extends Schema.Top> = {
  readonly path: string;
  readonly token: Redacted.Redacted<string>;
  readonly schema: S;
  readonly body?: unknown;
  readonly transport?: Transport;
};

const call = <S extends Schema.Codec<any, any>>({ path, token, schema, body, transport = proxyFetchLegacy }: Call<S>) =>
  Effect.tryPromise({
    try: () =>
      transport(new URL(`${CLOUDFLARE_API_URL}${path}`), {
        method: body === undefined ? 'GET' : 'POST',
        headers: { 'authorization': `Bearer ${Redacted.value(token)}`, 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }).then((answer) => answer.json()),
    catch: (cause) => new CloudflareRunError({ message: `Cloudflare did not answer ${path}.`, cause }),
  }).pipe(
    Effect.flatMap((answer) =>
      Schema.decodeUnknownEffect(schema)(answer).pipe(
        Effect.mapError((cause) => new CloudflareRunError({ message: `Unreadable answer from ${path}.`, cause })),
      ),
    ),
  );

const refusal = (errors: Schema.Schema.Type<typeof ApiErrors>, fallback: string, context: Record<string, unknown>) =>
  new CloudflareRunError({
    message: errors?.map((error) => error.message).join('; ') || fallback,
    context: { ...context, codes: errors?.map((error) => error.code) },
  });

/** The account a grant is for: a run is addressed by account, and the grant itself names none. */
export const fetchAccountId = (options: {
  readonly token: Redacted.Redacted<string>;
  readonly transport?: Transport;
}) =>
  Effect.gen(function* () {
    const { errors, result } = yield* call({ path: '/accounts', schema: AccountsResponse, ...options });
    const [account] = result ?? [];
    return account ? account.id : yield* Effect.fail(refusal(errors, 'The grant reaches no Cloudflare account.', {}));
  });

export type RunOptions = {
  readonly accountId: string;
  readonly token: Redacted.Redacted<string>;
  readonly model: string;
  readonly input: Record<string, unknown>;
  readonly transport?: Transport;
};

/** Runs a video model through Cloudflare's unified API and returns the URL of the clip. */
export const runVideoModel = ({ accountId, model, input, ...options }: RunOptions) =>
  Effect.gen(function* () {
    const { errors, result } = yield* call({
      path: `/accounts/${accountId}/ai/run`,
      schema: RunResponse,
      body: { model, input },
      ...options,
    });
    return (
      result?.video ??
      result?.result?.video ??
      (yield* Effect.fail(refusal(errors, `No video in the answer for ${model}.`, { model })))
    );
  });
