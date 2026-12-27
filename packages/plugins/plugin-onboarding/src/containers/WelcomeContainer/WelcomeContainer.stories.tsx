//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useState } from 'react';
import { expect, fireEvent, screen, userEvent } from 'storybook/test';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as ProcessManagerPlugin from '@dxos/app-framework/ProcessManagerPlugin';
import { withPluginManager } from '@dxos/app-framework/testing';
import { Config } from '@dxos/config';
import { DXN } from '@dxos/keys';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientEvents from '@dxos/plugin-client/ClientEvents';
import { ClientPlugin } from '@dxos/plugin-client/testing';
import * as AlertDialog from '@dxos/react-ui/AlertDialog';
import { withTheme } from '@dxos/react-ui/testing';

import { OnboardingCapabilities } from '../../capabilities/capabilities.ts';
import { OnboardingManager } from '../../onboarding-manager.ts';
import { translations } from '../../translations.ts';
import { WelcomeContainer, type WelcomeContainerProps } from './WelcomeContainer.tsx';

const HUB_URL = 'https://hub.example.com/';

const DefaultStory = () => {
  const [manager] = Hooks.useCapabilities(OnboardingCapabilities.Onboarding);
  const [invitation, setInvitation] = useState<WelcomeContainerProps['invitation']>();
  return (
    <AlertDialog.Root defaultOpen>
      <button
        hidden
        data-testid='open-link'
        onClick={() => setInvitation({ email: 'guest@example.com', code: 'XK4F9P2A' })}
      />
      {manager && <WelcomeContainer invitation={invitation} />}
    </AlertDialog.Root>
  );
};

const OnboardingStoryPlugin = Plugin.define(
  Plugin.makeMeta({ key: DXN.make('org.dxos.plugin.onboarding.story'), name: 'Onboarding (story)' }),
).pipe(
  Plugin.addModule<void>(
    Capability.inlineModule(
      'onboarding',
      {
        requires: [Capabilities.OperationInvoker, ClientCapabilities.Client],
        provides: [OnboardingCapabilities.Onboarding],
        activatesOn: ClientEvents.Initialized,
      },
      Effect.fnUntraced(function* () {
        const { invokePromise } = yield* Capabilities.OperationInvoker;
        const client = yield* ClientCapabilities.Client;
        const manager = new OnboardingManager({ client, invokePromise, hubUrl: HUB_URL });
        yield* Effect.addFinalizer(() => Effect.promise(() => manager.destroy()));
        return Capability.contribute(OnboardingCapabilities.Onboarding, manager);
      }),
    ),
  ),
  Plugin.make,
);

const meta = {
  title: 'plugins/plugin-onboarding/containers/WelcomeContainer',
  component: DefaultStory,
  decorators: [
    withTheme(),
    withPluginManager({
      plugins: [
        ClientPlugin.make({ config: new Config({ runtime: { app: { env: { DX_HUB_URL: HUB_URL } } } }) }),
        ProcessManagerPlugin.make(),
        OnboardingStoryPlugin(),
      ],
    }),
  ],
  parameters: { translations },
  // A Hub that accepts any code and address, and then cannot create the account.
  beforeEach: () => {
    const { fetch } = globalThis;
    globalThis.fetch = async (input, init) => {
      const { origin, pathname } = new URL(input instanceof Request ? input.url : input, window.location.href);
      if (origin !== new URL(HUB_URL).origin) {
        return fetch(input, init);
      }
      return pathname === '/account/invitation-code/redeem'
        ? Response.json({ success: false, message: 'Unavailable' }, { status: 503 })
        : Response.json({ success: true, data: { valid: true, exists: false } });
    };
    return () => {
      globalThis.fetch = fetch;
    };
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** The identity exists by the time redemption fails, and the user still has to be able to go on. */
export const RedemptionFails: Story = {
  play: async () => {
    await userEvent.click(await screen.findByRole('tab', { name: 'Sign Up' }, { timeout: 10_000 }));
    await userEvent.type(await screen.findByPlaceholderText('XXXX-XXXX'), 'XK4F9P2A{Enter}');
    await userEvent.type(await screen.findByPlaceholderText('Your email'), 'guest@example.com{Enter}');

    await expect(
      await screen.findByText(/Couldn't create your account just now/, undefined, { timeout: 5_000 }),
    ).toBeVisible();
    await expect(screen.getByText('Continue without an account')).toBeVisible();
    // An emailed login link does nothing for someone who has an identity.
    await expect(screen.queryByRole('tab', { name: 'Log In' })).toBeNull();

    // The way out stays on every step, and the error goes once a code is accepted.
    await userEvent.click(screen.getByText('Use a different invitation code'));
    await expect(screen.getByText('Continue without an account')).toBeVisible();
    await userEvent.type(screen.getByPlaceholderText('XXXX-XXXX'), '{Enter}');
    await screen.findByDisplayValue('guest@example.com');
    await expect(screen.queryByText(/Couldn't create your account just now/)).toBeNull();
  },
};

/** A native deep link can arrive while the welcome screen is already up. */
export const LinkOpenedLater: Story = {
  play: async () => {
    await screen.findByRole('tab', { name: 'Log In' }, { timeout: 10_000 });
    await expect(screen.queryByDisplayValue('guest@example.com')).toBeNull();
    await fireEvent.click(screen.getByTestId('open-link'));

    await expect(await screen.findByDisplayValue('guest@example.com')).toBeVisible();
    await expect(screen.queryByText('Or use your Atmosphere account.')).toBeNull();
  },
};
