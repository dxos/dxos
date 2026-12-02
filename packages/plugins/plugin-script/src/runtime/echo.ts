//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as OperationRegistry from '@dxos/compute/OperationRegistry';
import * as Echo from '@dxos/echo';
import { DXN } from '@dxos/keys';

/**
 * `@dxos/echo` as a script imports it. Its `Database.resolve` also takes an operation's DXN and answers the operation's
 * definition, as code mode's does, so a script runs any operation the app has:
 * `yield* Operation.invoke(yield* Database.resolve('dxn:org.dxos.operation.sheet.setRange'), input)`.
 * The plain resolver cannot, since a definition is code that lives with its handler rather than an entity the
 * registry holds. The runner provides {@link OperationRegistry.Service}; without it this is the plain resolver.
 */
export const make = (): Record<string, unknown> => ({
  ...Echo,
  Database: { ...Echo.Database, resolve },
});

const resolve = (ref: Parameters<typeof Echo.Database.resolve>[0], schema?: Echo.Type.AnyEntity) =>
  schema === undefined && DXN.isDXN(ref)
    ? Effect.flatMap(resolveOperation(ref), (found): Effect.Effect<unknown, never, Echo.Database.Service> =>
        Option.isSome(found) ? Effect.succeed(found.value) : Echo.Database.resolve(ref),
      )
    : schema === undefined
      ? Echo.Database.resolve(ref)
      : Echo.Database.resolve(ref, schema);

const resolveOperation = (key: string) =>
  Effect.flatMap(
    Effect.serviceOption(OperationRegistry.Service),
    Option.match({ onNone: () => Effect.succeedNone, onSome: (registry) => registry.resolve(key) }),
  );
