//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Context from 'effect/Context';
import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Documentation from '@dxos/assistant-toolkit/Documentation';
import { type TypeDescription, describeTypes } from '@dxos/assistant/Describe';
import * as Operation from '@dxos/compute/Operation';
import { Database, Obj, Registry, type Type } from '@dxos/echo';
import { makeRegistry } from '@dxos/echo-client';
import { StaticRefResolver } from '@dxos/echo/internal';
import { log } from '@dxos/log';

/** The host's registry could not be read, so what it publishes is unknown rather than absent. */
export class UnavailableError extends Data.TaggedError('DocumentationUnavailable')<{ readonly message: string }> {}

/** The plugins a search may offer, and why they are unknown where the host could not list them. */
export type Plugins = { readonly listed: readonly Documentation.DisabledPlugin[]; readonly failure?: string };

/** What the sandbox's `search` and `read` run against; see `BindingsContext.documentation`. */
export type Sources = {
  /** The database and registry they read, and the operations a skill's template runs. */
  readonly services: Context.Context<Database.Service | Registry.Service | Operation.Service>;
  /** Keys of the skills the conversation has enabled now, as `Documentation.keyOf` names them. */
  readonly enabledSkills: Effect.Effect<readonly string[]>;
  readonly types: Effect.Effect<readonly TypeDescription[]>;
  readonly plugins: Effect.Effect<Plugins>;
};

/** The sources where the code runs beside the host's own services: its registry, or else its database's. */
export const fromServices = (
  services: Context.Context<Database.Service | Operation.Service>,
  enabledSkills: Effect.Effect<readonly string[]> = Effect.succeed([]),
): Sources => {
  const registry = Option.getOrElse(
    Context.getOption(services, Registry.Service),
    () => Context.get(services, Database.Service).db.registry,
  );
  const context = Context.add(services, Registry.Service, registry);
  return {
    services: context,
    enabledSkills,
    types: Documentation.registeredTypes.pipe(Effect.provideContext(context)),
    plugins: Documentation.listDisabledPlugins.pipe(
      Effect.map((listed): Plugins => ({ listed })),
      Effect.catchCause((cause) =>
        Effect.sync((): Plugins => {
          log.warn('disabled plugins not listed for search', { cause: Cause.pretty(cause) });
          return { listed: [], failure: messageOf(cause) };
        }),
      ),
      Effect.provideContext(context),
    ),
  };
};

/** What the host's registry publishes, as JSON: the answer to a worker's `Registry.list`. */
export type Listing = {
  /** The skills, the documents they link and the operation records, in `Obj.toJSON` form. */
  readonly entities: readonly unknown[];
  readonly types: readonly TypeDescription[];
  readonly plugins: Plugins;
};

/** Lists `sources` for a worker, with the types a host publishes without registering them. */
export const list = (
  { services, types, plugins }: Sources,
  publishedTypes: () => Promise<readonly Type.AnyEntity[]> = async () => [],
): Effect.Effect<Listing, UnavailableError> =>
  Effect.gen(function* () {
    const entities = yield* Documentation.publications.pipe(Effect.provideContext(services));
    const registered = yield* types;
    const held = new Set(registered.map(({ dxn }) => dxn));
    const published = describeTypes(yield* Effect.tryPromise(publishedTypes)).filter(({ dxn }) => !held.has(dxn));
    return {
      entities: entities.map((entity): unknown => JSON.parse(JSON.stringify(Obj.toJSON(entity)))),
      types: [...registered, ...published],
      plugins: yield* plugins,
    };
  }).pipe(
    Effect.catchCause((cause) =>
      Effect.fail(new UnavailableError({ message: `The registry could not be read: ${messageOf(cause)}` })),
    ),
  );

/** The sources a {@link Listing} gives a worker, over the worker's own services. */
export const fromListing = (
  { entities, types, plugins }: Listing,
  services: Context.Context<Database.Service | Operation.Service>,
  enabledSkills: Effect.Effect<readonly string[]>,
): Effect.Effect<Sources, UnavailableError> =>
  Effect.tryPromise({
    try: async () => {
      // The texts a skill links have no registry URI, so its refs find them by id.
      const resolver = new StaticRefResolver();
      const held = await Promise.all(entities.map((json) => Obj.fromJSON(json, { refResolver: resolver })));
      held.forEach((entity) => resolver.addObject(entity));
      return {
        services: Context.add(services, Registry.Service, makeRegistry({ initial: held })),
        enabledSkills,
        types: Effect.succeed(types),
        plugins: Effect.succeed(plugins),
      };
    },
    catch: (error) =>
      new UnavailableError({ message: `The registry's listing could not be read: ${messageOf(Cause.fail(error))}` }),
  });

/** The first line of a cause: what failed, without the trace. */
export const messageOf = (cause: Cause.Cause<unknown>): string => {
  const error = Cause.squash(cause);
  // A `tryPromise` without its own error wraps what was thrown.
  const thrown = Cause.isUnknownError(error) ? (error.cause ?? error) : error;
  const text = thrown instanceof Error && thrown.message.length > 0 ? thrown.message : String(thrown);
  return text.split('\n')[0];
};
