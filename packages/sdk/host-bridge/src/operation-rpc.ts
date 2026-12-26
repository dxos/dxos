//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Rpc from 'effect/rpc/Rpc';
import * as RpcClient from 'effect/rpc/RpcClient';
import * as RpcGroup from 'effect/rpc/RpcGroup';
import * as Schema from 'effect/Schema';
import type * as Scope from 'effect/Scope';

import { layerProtocolRpcPortClient } from '@dxos/rpc';
import { type RpcConnection, connectWebSocket } from '@dxos/websocket-rpc';

import { type HostAddress } from './address.ts';

/** An operation of the app to run in it, for work that needs the app itself rather than its data. */
export type InvokeOperation = (key: string, input: unknown, options: { spaceId?: string }) => Promise<unknown>;

/** The app ran no such operation, or the operation failed. */
export class HostOperationError extends Schema.TaggedError<HostOperationError>()('HostOperationError', {
  message: Schema.String,
}) {}

/** Served beside the client services on every connection. Input and output are JSON text. */
export const HostOperationRpcs = RpcGroup.make(
  Rpc.make('HostOperation.invoke', {
    payload: { key: Schema.String, input: Schema.String, spaceId: Schema.optional(Schema.String) },
    success: Schema.String,
    error: HostOperationError,
  }),
);

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export const makeHostOperationHandlers = (invokeOperation: InvokeOperation | undefined) =>
  HostOperationRpcs.toLayer({
    'HostOperation.invoke': ({ key, input, spaceId }) =>
      Effect.tryPromise({
        try: async () => {
          if (!invokeOperation) {
            throw new Error('This app does not run operations for dx.');
          }
          return JSON.stringify((await invokeOperation(key, JSON.parse(input), { spaceId })) ?? null);
        },
        catch: (error) => new HostOperationError({ message: `${key} failed: ${describe(error)}` }),
      }),
  });

const closed = (connection: RpcConnection) =>
  Effect.promise(() => connection.closed).pipe(
    Effect.flatMap((reason) =>
      Effect.fail(new HostOperationError({ message: reason ?? 'Lost the connection to Composer.' })),
    ),
  );

/** Runs an operation in the app at `address`, over a connection of its own, and returns its output. */
export const invokeHostOperation = (
  { url }: HostAddress,
  { key, input, spaceId }: { key: string; input: unknown; spaceId?: string },
): Effect.Effect<unknown, HostOperationError> =>
  Effect.gen(function* (): Effect.fn.Return<unknown, HostOperationError, Scope.Scope> {
    const { connection, opened } = yield* Effect.acquireRelease(
      Effect.sync(() => connectWebSocket(url)),
      ({ connection }) => Effect.sync(() => connection.close()),
    );
    const request = Effect.gen(function* () {
      const client = yield* RpcClient.make(HostOperationRpcs, { disableTracing: true });
      return yield* client['HostOperation.invoke']({ key, input: JSON.stringify(input), spaceId });
    }).pipe(
      Effect.provide(layerProtocolRpcPortClient(connection)),
      Effect.catchTag('RpcClientError', (error) => Effect.fail(new HostOperationError({ message: error.message }))),
    );
    // The protocol speaks as soon as it is built, which a socket that is still opening refuses.
    const call = Effect.promise(() => opened).pipe(Effect.andThen(request));
    return JSON.parse(yield* Effect.raceFirst(call, closed(connection)));
  }).pipe(Effect.scoped);
