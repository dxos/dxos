//
// Copyright 2026 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Atom from 'effect/reactivity/Atom';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import { type Space, SpaceState } from '@dxos/client/echo';
import { Filter, Obj, type QueryResult } from '@dxos/echo';
import { EFK, type SpaceId } from '@dxos/keys';
import { Connection } from '@dxos/link';
import { log } from '@dxos/log';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';

import { OrmCapabilities } from '#types';

/** One source in one space, and the connection it was last asked to follow. */
type Held = { wanted: string | undefined; fiber: Fiber.Fiber<void> };

/** One space's connections and the sources they hold. */
type Entry = {
  connections?: QueryResult.QueryResult<Connection.Connection>;
  held: Map<string, Held>;
  unsubscribe: (() => void)[];
};

/**
 * Mounts each source into each open space that holds a connection of the source's connector, and takes it out when
 * the connection is deleted, the space closes or the source's plugin is disabled.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const registry = yield* Capabilities.AtomRegistry;
    const client = yield* ClientCapabilities.Client;
    const sources = yield* Capability.atom(OrmCapabilities.Source);

    const mounted = Atom.make<readonly OrmCapabilities.Mount[]>([]).pipe(Atom.keepAlive);
    const mark = (mount: OrmCapabilities.Mount, present: boolean) =>
      registry.set(mounted, [
        ...registry.get(mounted).filter(({ source, spaceId }) => source !== mount.source || spaceId !== mount.spaceId),
        ...(present ? [mount] : []),
      ]);

    /** By space and source. */
    const attached = new Map<string, OrmCapabilities.Attached>();
    const complete: OrmCapabilities.Complete = Effect.fnUntraced(function* (object) {
      const address = EFK.tryParse(Obj.getURI(object).toString());
      const prefix = address && `${EFK.getSpaceId(address)}/`;
      // The name of a mount is its source's own, so each source of the space is asked.
      for (const [key, handle] of prefix ? attached : []) {
        const whole = key.startsWith(prefix ?? '') ? yield* handle.complete(object) : undefined;
        if (whole) {
          return whole;
        }
      }
      return undefined;
    });

    const hold = (space: Space, source: OrmCapabilities.Source, connection: Connection.Connection) =>
      Effect.promise(async () => {
        // A row whose type the database does not know cannot be read.
        await client.addTypes([...source.types]);
        return (await connection.accessToken?.load())?.token;
      }).pipe(
        Effect.andThen((key) => source.attach(space.db, key ? { key } : {})),
        Effect.andThen((handle) =>
          Effect.acquireRelease(
            Effect.sync(() => {
              attached.set(`${space.id}/${source.id}`, handle);
              mark({ source: source.id, spaceId: space.id }, true);
            }),
            () =>
              Effect.sync(() => {
                attached.delete(`${space.id}/${source.id}`);
                mark({ source: source.id, spaceId: space.id }, false);
              }),
          ),
        ),
        Effect.andThen(Effect.never),
        Effect.scoped,
        Effect.catchCause((cause) =>
          Effect.sync(() => {
            // A source's errors must hold no address and no key, so the cause is safe to print.
            Cause.hasInterruptsOnly(cause) ||
              log.warn('source was not mounted', { source: source.id, space: space.id, error: Cause.pretty(cause) });
          }),
        ),
      );

    const entries = new Map<SpaceId, Entry>();
    const reconcile = () => {
      const known = new Map(registry.get(sources).map((source) => [source.id, source]));
      const spaces = new Map(client.spaces.get().map((space) => [space.id, space]));
      for (const space of spaces.values()) {
        if (!entries.has(space.id)) {
          const subscription = space.state.subscribe(reconcile);
          entries.set(space.id, { held: new Map(), unsubscribe: [() => subscription.unsubscribe()] });
        }
      }
      for (const [spaceId, entry] of entries) {
        const space = spaces.get(spaceId);
        const ready = space?.state.get() === SpaceState.SPACE_READY;
        if (space && ready && !entry.connections) {
          // Set before it is subscribed, since the first answer comes inside the call.
          entry.connections = space.db.query(Filter.type(Connection.Connection));
          entry.unsubscribe.push(entry.connections.subscribe(reconcile, { fire: true }));
        }
        for (const id of new Set([...known.keys(), ...entry.held.keys()])) {
          const source = known.get(id);
          // One mount of a source a space: a second connection adds no rows.
          const connection =
            ready && source
              ? entry.connections?.results.find(({ connectorId }) => connectorId === source.connectorId)
              : undefined;
          const held = entry.held.get(id) ?? { wanted: undefined, fiber: Effect.runFork(Effect.void) };
          entry.held.set(id, held);
          if (connection?.id !== held.wanted) {
            held.wanted = connection?.id;
            // The old mount is gone before the new one answers, so no row comes twice.
            held.fiber = Effect.runFork(
              Fiber.interrupt(held.fiber).pipe(
                Effect.andThen(space && source && connection ? hold(space, source, connection) : Effect.void),
              ),
            );
          }
        }
        if (!space) {
          entry.unsubscribe.forEach((unsubscribe) => unsubscribe());
          entries.delete(spaceId);
        }
      }
    };

    const subscription = client.spaces.subscribe(reconcile);
    const unsubscribeSources = registry.subscribe(sources, reconcile);
    reconcile();

    yield* Effect.addFinalizer(() =>
      Effect.suspend(() => {
        subscription.unsubscribe();
        unsubscribeSources();
        const fibers = [...entries.values()].flatMap(({ held, unsubscribe }) => {
          unsubscribe.forEach((unsubscribe) => unsubscribe());
          return [...held.values()].map(({ fiber }) => fiber);
        });
        entries.clear();
        return Fiber.interruptAll(fibers);
      }),
    );

    return [
      Capability.contribute(OrmCapabilities.Mounted, mounted),
      Capability.contribute(OrmCapabilities.Complete, complete),
    ];
  }),
);
