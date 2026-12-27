//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, onTestFinished, test, vi } from 'vitest';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { DXN } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as Harness from '@dxos/plugin-testing/Harness';

import { SpaceOperation } from '#types';

import navigationHandler from './navigation-handler.ts';

await Harness.preload({ plugins: [ClientPlugin.make({})] });

describe('NavigationHandler', () => {
  test('joins from a link to a space, unless it also has an account to create first', async ({ expect }) => {
    await using harness = await Harness.createComposerTestApp({ plugins: [ClientPlugin.make({}), HandlerPlugin()] });
    await EffectEx.runAndForwardErrors(initializeIdentity(harness.get(ClientCapabilities.Client)));
    const invoke = vi.spyOn(harness.get(Capabilities.OperationInvoker), 'invoke').mockReturnValue(Effect.void);
    const open = (search: string) => {
      const url = new URL(`https://composer.space/${search}`);
      vi.stubGlobal('window', { location: url });
      return EffectEx.runPromise(harness.get(AppCapabilities.NavigationHandler)(url));
    };
    vi.stubGlobal('history', { replaceState: () => {} });
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });

    await open('?spaceInvitationCode=with-account&accountInvitationCode=XK4F9P2A&email=guest%40example.com');
    await open('?spaceInvitationCode=space-alone');
    expect(invoke.mock.calls.map(([operation, input]) => ({ key: operation.meta.key, input }))).toEqual([
      { key: SpaceOperation.Join.meta.key, input: { invitationCode: 'space-alone' } },
    ]);
  });
});

const HandlerPlugin = Plugin.define(
  Plugin.makeMeta({ key: DXN.make('org.dxos.plugin.space.test.navigationHandler'), name: 'Test' }),
).pipe(
  Plugin.addModule<void>(
    Capability.inlineModule(
      'navigation-handler',
      {
        requires: [Capabilities.OperationInvoker, ClientCapabilities.Client],
        provides: [AppCapabilities.NavigationHandler],
      },
      () => navigationHandler({}),
    ),
  ),
  Plugin.make,
);
