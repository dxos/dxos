//
// Copyright 2026 DXOS.org
//

import { describe, onTestFinished, test, vi } from 'vitest';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { Trigger } from '@dxos/async';
import { Client } from '@dxos/client';
import { TestBuilder } from '@dxos/client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN } from '@dxos/keys';
import * as Harness from '@dxos/plugin-testing/Harness';

import { OnboardingManager } from '../onboarding-manager.ts';
import { OnboardingCapabilities, type OnboardingOptions } from './capabilities.ts';
import navigationHandler from './navigation-handler.ts';

describe('NavigationHandler', () => {
  test('passes on a link with an account to create, unless the manager has already taken it', async ({ expect }) => {
    await using harness = await Harness.createComposerTestApp({
      plugins: [HandlerPlugin({ generateDemoSpace: false, invitationProp: 'invite' })],
    });
    const handle = harness.get(AppCapabilities.NavigationHandler);
    const link = new URL(
      'https://composer.space/?invite=space-code&accountInvitationCode=XK4F9P2A&email=guest%40example.com',
    );
    vi.stubGlobal('window', { location: link });
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    await EffectEx.runPromise(handle(link));

    const manager = await createManager(harness.get(Capabilities.OperationInvoker));
    const open = vi.spyOn(manager, 'openInvitation').mockResolvedValue();
    harness.capabilities.contribute({
      module: 'test',
      interface: OnboardingCapabilities.Onboarding,
      implementation: manager,
    });
    await expect
      .poll(() => open.mock.calls)
      .toEqual([[{ spaceCode: 'space-code', accountCode: 'XK4F9P2A', email: 'guest@example.com' }]]);

    const read = new Trigger();
    vi.stubGlobal('window', {
      get location() {
        read.wake();
        return new URL('https://composer.space/');
      },
    });
    await EffectEx.runPromise(handle(link));
    await read.wait();
    expect(open).toHaveBeenCalledOnce();
  });
});

const HandlerPlugin = Plugin.define<OnboardingOptions>(
  Plugin.makeMeta({ key: DXN.make('org.dxos.plugin.onboarding.test.navigationHandler'), name: 'Test' }),
).pipe(
  Plugin.addModule(
    Capability.inlineModule('navigation-handler', { provides: [AppCapabilities.NavigationHandler] }, navigationHandler),
  ),
  Plugin.make,
);

const createManager = async ({ invokePromise }: Capabilities.OperationInvoker) => {
  const builder = new TestBuilder();
  const client = new Client({ services: builder.createLocalClientServices() });
  await client.initialize();
  onTestFinished(async () => {
    await client.destroy();
    await builder.destroy();
  });
  return new OnboardingManager({ client, invokePromise });
};
