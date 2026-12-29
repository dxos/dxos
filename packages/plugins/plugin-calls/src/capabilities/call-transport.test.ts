//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test, vi } from 'vitest';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { RealtimeKitSessionImpl } from '@dxos/av';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientEvents from '@dxos/plugin-client/ClientEvents';
import { ClientPlugin } from '@dxos/plugin-client/testing';
import * as Harness from '@dxos/plugin-testing/Harness';
import { Client, Config } from '@dxos/react-client';

import { CallsCapabilities } from '#types';

import { CallManager } from '../calls/index.ts';
import { MediaServiceImpl } from '../calls/media-service.ts';
import { DISPLAY_NAME_DIALOG } from '../constants.ts';
import callTransport from './call-transport.ts';

const ROOM_ID = 'echo:/room-under-test';
const OTHER_ROOM_ID = 'echo:/other-room';

const config = new Config({
  runtime: { services: { edgeServices: [{ name: 'calls', endpoint: 'http://localhost:0/calls' }] } },
});

await Harness.preload({ plugins: [ClientPlugin.make({ config })] });

// The first client to start imports the service host, which can take longer on a busy machine than a test may.
const firstClient = new Client({ config });
await firstClient.initialize();
await firstClient.destroy();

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

  test('a newer join replaces those that still wait for the name', async ({ expect }) => {
    await using app = await setup({});
    await app.provider.join(ROOM_ID);
    await app.provider.join(ROOM_ID);
    await app.dialogs[0].props?.onSaved();
    expect(app.join).not.toHaveBeenCalled();

    // The name can be seen before the save that sets it has ended, so this one joins at once.
    await EffectEx.runPromise(app.identity.updateProfile({ displayName: 'Alice' }));
    await app.provider.join(OTHER_ROOM_ID);
    for (const { props } of app.dialogs) {
      await props?.onSaved();
    }

    expect(app.dialogs).toHaveLength(2);
    expect(app.join).toHaveBeenCalledOnce();
    expect(app.roomId()).toBe(OTHER_ROOM_ID);
  });

  test('shows a failure to leave the call in progress', async ({ expect }) => {
    await using app = await setup({ displayName: 'Alice' });
    vi.spyOn(app.manager, 'joined', 'get').mockReturnValue(true);
    vi.spyOn(app.manager, 'leave').mockRejectedValue(new Error('cannot leave'));

    await expect(app.provider.join(ROOM_ID)).rejects.toThrow('cannot leave');
    expect(app.toasts).toMatchObject([{ description: 'cannot leave' }]);
    expect(app.join).not.toHaveBeenCalled();
  });
});

/** The transport over a real identity, with a call manager whose join reaches no meeting. */
const setup = async ({ displayName }: { displayName?: string }) => {
  const dialogs: Operation.Definition.Input<typeof LayoutOperation.UpdateDialog>[] = [];
  const updateDialog = LayoutOperation.UpdateDialog.pipe(
    Operation.withHandler((input) => Effect.sync(() => void dialogs.push(input))),
  );
  const toasts: Operation.Definition.Input<typeof LayoutOperation.AddToast>[] = [];
  const addToast = LayoutOperation.AddToast.pipe(
    Operation.withHandler((input) => Effect.sync(() => void toasts.push(input))),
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
        Effect.succeed(
          Capability.contribute(Capabilities.OperationHandler, OperationHandlerSet.make(addToast, updateDialog)),
        ),
      ),
    ),
    Plugin.make,
  );
  const harness = await Harness.createComposerTestApp({
    plugins: [ClientPlugin.make({ config }), TestPlugin()],
  });
  await harness.get(ClientCapabilities.Client).waitUntilInitialized();
  const identity = harness.get(ClientCapabilities.IdentityService);
  await EffectEx.runPromise(identity.create({ displayName }));
  // Ends once the modules of the event, the transport among them, have contributed.
  await harness.fire(ClientEvents.Initialized);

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
    identity,
    join,
    manager,
    toasts,
    provider: harness.get(CallsCapabilities.CallTransportProvider),
    roomId: () => harness.registry.get(manager.roomIdAtom),
    [Symbol.asyncDispose]: () => harness.dispose(),
  };
};
