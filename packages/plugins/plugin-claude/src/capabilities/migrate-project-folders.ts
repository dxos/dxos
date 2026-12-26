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
import { type Space, SpaceState } from '@dxos/client/echo';
import * as Project from '@dxos/compute/Project';
import { Database, Filter } from '@dxos/echo';
import { log } from '@dxos/log';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { toPublicKey } from '@dxos/protocols/buf';

import { ClaudeCapabilities, type State } from '#types';

import * as Workspace from '../agents/Workspace.ts';

const hasPending = (state: State.State): boolean =>
  state.repositories !== undefined && Object.keys(state.repositories).length > 0;

/**
 * Moves the folders stored in `stateAtom` for the projects in the database onto those projects;
 * entries for projects not in this database stay in `stateAtom` for their own spaces.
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
    const current = registry.get(stateAtom);
    let next = current;
    let moved = 0;
    for (const project of projects) {
      const updated = Workspace.moveProjectFolder(project, { device: key, state: next });
      if (updated !== next) {
        next = updated;
        moved++;
      }
    }
    if (next !== current) {
      registry.set(stateAtom, next);
    }
    return moved;
  });

const migrateSpace = (
  space: Space,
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
          ? log.info('project folders moved to workspace annotations', { space: space.id, projects })
          : log.verbose('no project folders to move', { space: space.id }),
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
 * Moves folders chosen before D-20 out of this device's local state (`State.repositories`) onto
 * each project's workspace annotation as its space becomes ready, once per space per session.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const client = yield* ClientCapabilities.Client;
    const registry = yield* Capabilities.AtomRegistry;
    const stateAtom = yield* ClaudeCapabilities.State;
    const device = () => toPublicKey(client.halo.device?.deviceKey)?.toHex();

    const started = new Map<string, Fiber.Fiber<void>>();
    const migrate = (spaces: readonly Space[]) => {
      if (!device() || !hasPending(registry.get(stateAtom))) {
        return;
      }
      for (const space of spaces) {
        if (space.state.get() === SpaceState.SPACE_READY && !started.has(space.id)) {
          started.set(space.id, Effect.runFork(migrateSpace(space, { device, registry, stateAtom })));
        }
      }
    };

    migrate(client.spaces.get());
    const spacesSub = client.spaces.subscribe(migrate);
    const identitySub = client.halo.identity.subscribe(() => migrate(client.spaces.get()));
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        spacesSub.unsubscribe();
        identitySub.unsubscribe();
      }).pipe(Effect.andThen(Fiber.interruptAll(started.values()))),
    );

    return [];
  }),
);
