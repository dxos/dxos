//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import { describe, test, vi } from 'vitest';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { RealtimeKitSessionImpl } from '@dxos/av';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import { invariant } from '@dxos/invariant';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientEvents from '@dxos/plugin-client/ClientEvents';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as Harness from '@dxos/plugin-testing/Harness';
import { Config } from '@dxos/react-client';

import { CallsCapabilities } from '#types';

import { CallManager } from '../calls/index.ts';
import { MediaServiceImpl } from '../calls/media-service.ts';
import { DISPLAY_NAME_DIALOG } from '../constants.ts';
import callTransport from './call-transport.ts';

const ROOM_ID = 'echo:/room-under-test';

const config = new Config({
  runtime: { services: { edgeServices: [{ name: 'calls', endpoint: 'http://localhost:0/calls' }] } },
});

await Harness.preload({ plugins: [ClientPlugin.make({ config })] });

describe('CallTransport', () => {
  test('joins at once for a user with a display name', async ({ expect }) => {
    await using app = await setup({ displayName: 'Alice' });
    await app.provider.join(ROOM_ID);

    expect(app.dialogs).toEqual([]);
    expect(app.join).toHaveBeenCalledOnce();
  });

  test.for([undefined, '  '])(
    'asks for a display name before the join when it is %o',
    async (displayName, { expect }) => {
      await using app = await setup({ displayName });
      await app.provider.join(ROOM_ID);

      expect(app.join).not.toHaveBeenCalled();
      const [dialog] = app.dialogs;
      expect(dialog).toMatchObject({ subject: DISPLAY_NAME_DIALOG });

      await dialog.props?.onSaved();
      expect(app.join).toHaveBeenCalledOnce();
      expect(app.roomId()).toBe(ROOM_ID);
    },
  );
});

/** The transport over a real identity, with a call manager whose join reaches no meeting. */
const setup = async ({ displayName }: { displayName?: string }) => {
  const dialogs: Operation.Definition.Input<typeof LayoutOperation.UpdateDialog>[] = [];
  const updateDialog = LayoutOperation.UpdateDialog.pipe(
    Operation.withHandler((input) => Effect.sync(() => void dialogs.push(input))),
  );
  const TestPlugin = Plugin.define({
    profile: { key: 'org.dxos.test.callTransport', name: 'Call transport test' },
  }).pipe(
    Plugin.addModule(
      // The plugin's own module, which is for browsers only.
      Capability.inlineModule(
        'call-transport',
        {
          requires: [ClientCapabilities.Client],
          provides: [CallsCapabilities.CallTransportProvider],
          activatesOn: ClientEvents.Initialized,
        },
        callTransport,
      ),
    ),
    Plugin.addModule(
      Capability.inlineModule('layout', { provides: [Capabilities.OperationHandler] }, () =>
        Effect.succeed(Capability.contribute(Capabilities.OperationHandler, OperationHandlerSet.make(updateDialog))),
      ),
    ),
    Plugin.make,
  );
  const harness = await Harness.createComposerTestApp({
    plugins: [
      ClientPlugin.make({
        config,
        onClientInitialized: ({ client }) => Effect.asVoid(initializeIdentity(client, { displayName })),
      }),
      TestPlugin(),
    ],
  });
  const identity = await harness.waitForCapability(ClientCapabilities.IdentityService);
  await vi.waitFor(() => invariant(Option.isSome(identity.getSnapshot()), 'no identity yet'), { timeout: 10_000 });

  const session = new RealtimeKitSessionImpl(() => Promise.reject(new Error('no meeting in this test')));
  const manager = new CallManager({
    registry: harness.registry,
    identity,
    session,
    media: new MediaServiceImpl({ session, registry: harness.registry }),
    joinRoom: () => Promise.reject(new Error('no calls-service in this test')),
    findRoomMeeting: async () => undefined,
    listMeetingParticipants: async () => undefined,
  });
  const join = vi.spyOn(manager, 'join').mockResolvedValue();
  harness.capabilities.contribute({ module: 'test', interface: CallsCapabilities.Manager, implementation: manager });

  return {
    dialogs,
    join,
    provider: await harness.waitForCapability(CallsCapabilities.CallTransportProvider),
    roomId: () => harness.registry.get(manager.roomIdAtom),
    [Symbol.asyncDispose]: () => harness.dispose(),
  };
};
