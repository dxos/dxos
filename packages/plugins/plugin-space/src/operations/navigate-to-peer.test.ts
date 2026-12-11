//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Atom from 'effect/reactivity/Atom';
import { describe, test } from 'vitest';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import { DXN } from '@dxos/echo';
import { EID, SpaceId } from '@dxos/keys';
import * as Harness from '@dxos/plugin-testing/Harness';

import { SpaceCapabilities, SpaceOperation } from '#types';

import handler from './navigate-to-peer.ts';

const PEER = 'peer';

describe('SpaceOperation.NavigateToPeer', () => {
  test("opens the space's Home for a peer on it", async ({ expect }) => {
    const calls: unknown[] = [];
    await using harness = await Harness.createComposerTestApp({ plugins: [makeTestPlugin(calls)] });
    const spaceId = SpaceId.random();
    const now = Date.now();
    const registry = harness.get(Capabilities.AtomRegistry);
    registry.update(harness.get(SpaceCapabilities.EphemeralState), (state) => ({
      ...state,
      viewersByObject: {
        [EID.make({ spaceId })]: {
          [PEER]: { 'peer-session': { lastSeen: now, movedAt: now, currentlyAttended: true } },
        },
      },
    }));

    await harness.runPromise(Operation.invoke(SpaceOperation.NavigateToPeer, { spaceId, identityKey: PEER }));
    expect(calls).toEqual([{ subject: [GraphPath.getSpaceHomePath(spaceId)] }]);
  });

  test('does nothing for a peer who attends nothing in the space', async ({ expect }) => {
    const calls: unknown[] = [];
    await using harness = await Harness.createComposerTestApp({ plugins: [makeTestPlugin(calls)] });

    await harness.runPromise(
      Operation.invoke(SpaceOperation.NavigateToPeer, { spaceId: SpaceId.random(), identityKey: PEER }),
    );
    expect(calls).toEqual([]);
  });
});

/** The operation over an empty layout that records what it is asked to open. */
const makeTestPlugin = (calls: unknown[]): Plugin.Plugin =>
  Plugin.define(
    Plugin.makeMeta({ key: DXN.make('org.dxos.plugin.space.test.navigateToPeer'), name: 'Navigate To Peer (test)' }),
  ).pipe(
    Plugin.addModule<void>(
      Capability.inlineModule(
        'layout',
        { provides: [AppCapabilities.Layout, Capabilities.OperationHandler, SpaceCapabilities.EphemeralState] },
        () =>
          Effect.succeed([
            Capability.contribute(
              AppCapabilities.Layout,
              Atom.make<AppCapabilities.Layout>({
                mode: 'solo',
                dialogOpen: false,
                sidebarOpen: false,
                complementarySidebarOpen: false,
                workspace: 'root',
                active: [],
                inactive: [],
                scrollIntoView: undefined,
              }).pipe(Atom.keepAlive),
            ),
            Capability.contribute(
              SpaceCapabilities.EphemeralState,
              SpaceCapabilities.makeEphemeralState('local-session'),
            ),
            Capability.contribute(
              Capabilities.OperationHandler,
              OperationHandlerSet.make(
                handler,
                Operation.withHandler(LayoutOperation.Open, (input) =>
                  Effect.sync(() => calls.push(input)).pipe(Effect.as(input.subject)),
                ),
              ),
            ),
          ]),
      ),
    ),
    Plugin.make,
  )();
