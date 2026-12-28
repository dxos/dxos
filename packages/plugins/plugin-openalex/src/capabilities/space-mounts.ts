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
import { type SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';

import { OpenAlexCapabilities } from '#types';

import * as OpenAlexMount from '../mount/OpenAlexMount.ts';

/** One space's mount, and what it was asked to be: `undefined` for none, else the key it reads with. */
type Entry = {
  wanted: string | undefined;
  fiber: Fiber.Fiber<void>;
  unsubscribe: () => void;
};

/**
 * Mounts OpenAlex into every open space while the setting is on, and takes it out when the setting goes off, the key
 * changes or the space closes.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* ({ fetch }: OpenAlexCapabilities.PluginOptions = {}) {
    const registry = yield* Capabilities.AtomRegistry;
    const client = yield* ClientCapabilities.Client;
    const settings = yield* OpenAlexCapabilities.SettingsAtom;

    // A row whose type the database does not know cannot be read.
    yield* Effect.promise(() => client.addTypes(OpenAlexMount.types));

    const mounted = Atom.make<readonly SpaceId[]>([]).pipe(Atom.keepAlive);
    const mark = (spaceId: SpaceId, present: boolean) =>
      registry.set(mounted, [...registry.get(mounted).filter((id) => id !== spaceId), ...(present ? [spaceId] : [])]);

    const hold = (space: Space, key: string) =>
      OpenAlexMount.attach(space.db, { fetch, ...(key && { key }) }).pipe(
        Effect.andThen(
          Effect.acquireRelease(
            Effect.sync(() => mark(space.id, true)),
            () => Effect.sync(() => mark(space.id, false)),
          ),
        ),
        Effect.andThen(Effect.never),
        Effect.scoped,
        Effect.catchCause((cause) =>
          Effect.sync(() => {
            // The adapter's errors hold no URL and no key, so the cause is safe to print.
            Cause.hasInterruptsOnly(cause) ||
              log.warn('OpenAlex was not mounted', { space: space.id, error: Cause.pretty(cause) });
          }),
        ),
      );

    const entries = new Map<SpaceId, Entry>();
    const reconcile = () => {
      const { enabled, apiKey = '' } = registry.get(settings);
      const spaces = new Map(client.spaces.get().map((space) => [space.id, space]));
      for (const space of spaces.values()) {
        if (!entries.has(space.id)) {
          const subscription = space.state.subscribe(reconcile);
          entries.set(space.id, {
            wanted: undefined,
            fiber: Effect.runFork(Effect.void),
            unsubscribe: () => subscription.unsubscribe(),
          });
        }
      }
      for (const [spaceId, entry] of entries) {
        const space = spaces.get(spaceId);
        const wanted = enabled && space?.state.get() === SpaceState.SPACE_READY ? apiKey.trim() : undefined;
        if (wanted !== entry.wanted) {
          entry.wanted = wanted;
          // The old mount is gone before the new one answers, so no row comes twice.
          entry.fiber = Effect.runFork(
            Fiber.interrupt(entry.fiber).pipe(
              Effect.andThen(space && wanted !== undefined ? hold(space, wanted) : Effect.void),
            ),
          );
        }
        if (!space) {
          entry.unsubscribe();
          entries.delete(spaceId);
        }
      }
    };

    const unsubscribeSettings = registry.subscribe(settings, reconcile);
    const subscription = client.spaces.subscribe(reconcile);
    reconcile();

    yield* Effect.addFinalizer(() =>
      Effect.suspend(() => {
        unsubscribeSettings();
        subscription.unsubscribe();
        const fibers = [...entries.values()].map(({ fiber, unsubscribe }) => {
          unsubscribe();
          return fiber;
        });
        entries.clear();
        return Fiber.interruptAll(fibers);
      }),
    );

    return [Capability.contribute(OpenAlexCapabilities.Mounted, mounted)];
  }),
);
