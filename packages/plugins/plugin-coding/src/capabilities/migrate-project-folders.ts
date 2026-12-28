//
// Copyright 2026 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import type * as Atom from 'effect/reactivity/Atom';
import type * as Registry from 'effect/reactivity/AtomRegistry';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Project from '@dxos/compute/Project';
import { Database, Filter } from '@dxos/echo';
import { log } from '@dxos/log';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { toPublicKey } from '@dxos/protocols/buf';
import { SpaceState } from '@dxos/protocols/buf/dxos/client/invitation_pb';

import { CodingCapabilities, type State } from '#types';

import * as ProjectFolder from '../ProjectFolder.ts';

const hasPending = (state: State.State): boolean =>
  state.repositories !== undefined && Object.keys(state.repositories).length > 0;

/**
 * Copies the folders stored in `stateAtom` for the projects in the database onto those that name none for this
 * device; returns how many it copied.
 */
export const migrateSpaceFolders = ({
  device,
  registry,
  stateAtom,
}: {
  device: () => string | undefined;
  registry: Registry.AtomRegistry;
  stateAtom: Atom.Writable<State.State>;
}): Effect.Effect<number, never, Database.Service> =>
  Effect.gen(function* () {
    if (!device() || !hasPending(registry.get(stateAtom))) {
      return 0;
    }
    const projects = yield* Database.query(Filter.type(Project.Project)).run;
    const key = device();
    if (!key) {
      return 0;
    }
    const state = registry.get(stateAtom);
    return projects.filter((project) => ProjectFolder.copy(project, { device: key, state })).length;
  });

const migrateSpace = (
  space: { readonly id: string; readonly db: Database.Database },
  options: {
    device: () => string | undefined;
    registry: Registry.AtomRegistry;
    stateAtom: Atom.Writable<State.State>;
  },
) =>
  migrateSpaceFolders(options).pipe(
    Effect.provide(Database.layer(space.db)),
    Effect.tap((projects) =>
      Effect.sync(() =>
        projects > 0
          ? log.info('project folders copied to workspace annotations', { space: space.id, projects })
          : log.verbose('no project folders to copy', { space: space.id }),
      ),
    ),
    Effect.asVoid,
    Effect.catchCause((cause) =>
      Effect.sync(() => {
        Cause.hasInterruptsOnly(cause) ||
          log.warn('project folder migration failed', { space: space.id, error: Cause.pretty(cause) });
      }),
    ),
  );

/**
 * Copies folders chosen before projects carried them from this device's local state (`State.repositories`) onto
 * each project's workspace annotation as its space becomes ready, once per space per session.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const client = yield* ClientCapabilities.Client;
    const registry = yield* Capabilities.AtomRegistry;
    const stateAtom = yield* CodingCapabilities.State;
    const device = () => toPublicKey(client.halo.device?.deviceKey)?.toHex();

    const started = new Map<string, Fiber.Fiber<void>>();
    const migrate = () => {
      if (!device() || !hasPending(registry.get(stateAtom))) {
        return;
      }
      for (const space of client.spaces.get()) {
        if (space.state.get() === SpaceState.SPACE_READY && !started.has(space.id)) {
          started.set(space.id, Effect.runFork(migrateSpace(space, { device, registry, stateAtom })));
        }
      }
    };

    migrate();
    const spacesSub = client.spaces.subscribe(migrate);
    const identitySub = client.halo.identity.subscribe(migrate);
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        spacesSub.unsubscribe();
        identitySub.unsubscribe();
      }).pipe(Effect.andThen(Fiber.interruptAll(started.values()))),
    );

    return [];
  }),
);
