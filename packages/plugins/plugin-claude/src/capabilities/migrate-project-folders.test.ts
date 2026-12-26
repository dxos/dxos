//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Atom from 'effect/reactivity/Atom';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Scope from 'effect/Scope';
import { expect, test } from 'vitest';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import { Client } from '@dxos/client';
import { SpaceState } from '@dxos/client/echo';
import * as Agent from '@dxos/compute/Agent';
import * as Project from '@dxos/compute/Project';
import * as Workspace from '@dxos/compute/Workspace';
import { Database, Feed, Filter, Obj, Ref } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { toPublicKey } from '@dxos/protocols/buf';

import { ClaudeCapabilities, type State } from '#types';

import migrateProjectFolders, { migrateSpaceFolders } from './migrate-project-folders.ts';

const TestLayer = TestDatabaseLayer({ types: [Project.Project, Agent.Session, Feed.Feed] });

describe('migrateProjectFolders', () => {
  it.effect(
    'moves stored folders onto projects in the space, skips set or blank ones, and keeps unknown projects',
    () =>
      Effect.gen(function* () {
        const moved = yield* Database.add(Project.make({ name: 'Moved' }));
        const kept = yield* Database.add(Project.make({ name: 'Kept' }));
        const blank = yield* Database.add(Project.make({ name: 'Blank' }));
        Workspace.setHostPath(kept, 'laptop', '/already-set');

        const chat = yield* Database.add(Agent.makeSession({ feed: Ref.make(yield* Database.add(Feed.make())) }));
        Obj.setParent(chat, moved);

        const registry = Registry.make();
        const stateAtom = Atom.make<State.State>({
          repositories: {
            [moved.id]: '/Users/ada/moved',
            [kept.id]: '/Users/ada/old',
            [blank.id]: '   ',
            'unknown-project-id': '/Users/ada/other-space',
          },
        }).pipe(Atom.keepAlive);

        const count = yield* migrateSpaceFolders({ device: () => 'laptop', registry, stateAtom });
        expect(count).toBe(3);

        expect(Workspace.hostPath(Workspace.get(moved), 'laptop')).toBe('/Users/ada/moved');
        expect(yield* Workspace.resolveHostPath(chat, 'laptop')).toBe('/Users/ada/moved');
        expect(Workspace.hostPath(Workspace.get(kept), 'laptop')).toBe('/already-set');
        expect(Workspace.get(blank)).toEqual([]);
        expect(registry.get(stateAtom)).toEqual({
          repositories: { 'unknown-project-id': '/Users/ada/other-space' },
        });
      }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('does nothing while the device has no key', () =>
    Effect.gen(function* () {
      const project = yield* Database.add(Project.make({ name: 'Waiting' }));
      const registry = Registry.make();
      const initial: State.State = { repositories: { [project.id]: '/Users/ada/waiting' } };
      const stateAtom = Atom.make<State.State>(initial).pipe(Atom.keepAlive);

      const count = yield* migrateSpaceFolders({ device: () => undefined, registry, stateAtom });
      expect(count).toBe(0);
      expect(Workspace.get(project)).toEqual([]);
      expect(registry.get(stateAtom)).toBe(initial);
    }).pipe(Effect.provide(TestLayer)),
  );

  test('migrates each space as it becomes ready once the client has a device key', async () => {
    const firstProject = Project.make({ name: 'First' });
    const secondProject = Project.make({ name: 'Second' });

    const client = new Client({ types: [Project.Project] });
    await client.initialize();
    try {
      const registry = Registry.make();
      const stateAtom = Atom.make<State.State>({
        repositories: {
          [firstProject.id]: '/Users/ada/first',
          [secondProject.id]: '/Users/ada/second',
          missing: '/Users/ada/missing',
        },
      }).pipe(Atom.keepAlive);

      const runModule = (scope: Scope.Closeable) =>
        EffectEx.runPromise(
          migrateProjectFolders().pipe(
            Effect.provideService(Capabilities.AtomRegistry, registry),
            Effect.provideService(ClientCapabilities.Client, client),
            Effect.provideService(ClaudeCapabilities.State, stateAtom),
            Scope.provide(scope),
          ),
        );

      // Activated before an identity exists: halo.device has no key yet, so nothing moves.
      const beforeIdentity = Effect.runSync(Scope.make());
      await runModule(beforeIdentity);
      expect(Object.keys(registry.get(stateAtom).repositories ?? {})).toHaveLength(3);
      await EffectEx.runPromise(Scope.close(beforeIdentity, Exit.void));

      await client.halo.createIdentity();
      const device = toPublicKey(client.halo.device?.deviceKey)?.toHex();
      expect(device).toBeDefined();

      const spaceA = await client.spaces.create({ name: 'A' });
      await spaceA.waitUntilReady();
      spaceA.db.add(firstProject);

      const spaceB = await client.spaces.create({ name: 'B' });
      await spaceB.waitUntilReady();
      spaceB.db.add(secondProject);
      await spaceB.close();
      await expect.poll(() => spaceB.state.get()).toBe(SpaceState.SPACE_INACTIVE);

      const startup = Effect.runSync(Scope.make());
      try {
        await runModule(startup);

        await expect.poll(() => Workspace.hostPath(Workspace.get(firstProject), device)).toBe('/Users/ada/first');
        expect(registry.get(stateAtom)).toEqual({
          repositories: {
            [secondProject.id]: '/Users/ada/second',
            missing: '/Users/ada/missing',
          },
        });

        await spaceB.open();
        await spaceB.waitUntilReady();
        const [reloadedSecond] = await spaceB.db.query(Filter.type(Project.Project)).run();
        await expect
          .poll(() => reloadedSecond && Workspace.hostPath(Workspace.get(reloadedSecond), device))
          .toBe('/Users/ada/second');
        expect(registry.get(stateAtom)).toEqual({
          repositories: { missing: '/Users/ada/missing' },
        });
      } finally {
        await EffectEx.runPromise(Scope.close(startup, Exit.void));
      }
    } finally {
      await client.destroy();
    }
  });
});
