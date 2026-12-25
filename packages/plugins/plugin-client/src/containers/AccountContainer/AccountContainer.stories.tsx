//
// Copyright 2026 DXOS.org
//

import { useAtomSet } from '@effect/atom-react/Hooks';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as ProcessManagerPlugin from '@dxos/app-framework/ProcessManagerPlugin';
import * as Surface from '@dxos/app-framework/Surface';
import { withPluginManager } from '@dxos/app-framework/testing';
import { HubHttpClient } from '@dxos/edge-client';
import { Form } from '@dxos/react-ui-form';
import * as Button from '@dxos/react-ui/Button';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import * as ClientPlugin from '#meta';
import { initializeIdentity } from '#testing';
import { translations } from '#translations';
import { ClientCapabilities, ClientSurface } from '#types';

import { AccountContainer } from './AccountContainer.tsx';

/**
 * A `HubHttpClient` whose account lookup is answered locally. Constructed for real and overridden
 * per method — a partial stand-in would need a cast, and `setIdentity` (called by the hook on every
 * identity change) has to keep working.
 */
const stubHubHttpClient = (account: { email: string; emailVerified: boolean }) => {
  const client = new HubHttpClient('https://hub.test');
  client.getAccount = async () => ({
    identityDid: 'did:key:test',
    email: account.email,
    emailVerified: account.emailVerified,
    createdAt: new Date(0).toISOString(),
    invitationsRemaining: 2,
  });
  return client;
};

const TEST_ACCOUNT = {
  identityDid: 'did:key:test',
  email: 'test+story@dxos.org',
  emailVerified: true,
  createdAt: new Date(0).toISOString(),
  invitationsRemaining: 0,
};

const accountlessHubHttpClient = () => {
  const client = new HubHttpClient('https://hub.test');
  client.getAccount = async () => {
    throw Object.assign(new Error('No account.'), { data: { type: 'no_account' } });
  };
  return client;
};

const GetAccountField = () => {
  const setCache = useAtomSet(Hooks.useCapability(ClientCapabilities.AccountCache));
  return (
    <Form.Field standalone label='Get account'>
      <Button.Root size='sm' onClick={() => setCache((cache) => ({ ...cache, account: TEST_ACCOUNT }))}>
        Get account
      </Button.Root>
    </Form.Field>
  );
};

const decorators = (hub?: HubHttpClient, capabilities: Capability.AnyContribution[] = []) => [
  withTheme(),
  withLayout({ layout: 'fullscreen' }),
  withPluginManager({
    plugins: [
      ClientPlugin.make({
        onClientInitialized: ({ client }) =>
          Effect.gen(function* () {
            yield* initializeIdentity(client);
          }),
      }),
      ProcessManagerPlugin.make(),
    ],
    capabilities: [...(hub ? [Capability.contribute(ClientCapabilities.HubHttpClient, hub)] : []), ...capabilities],
  }),
];

const meta = {
  title: 'plugins/plugin-client/containers/AccountContainer',
  component: AccountContainer,
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof AccountContainer>;

export default meta;

type Story = StoryObj<typeof meta>;

/** No hub client configured, so the container reports that the identity has no edge access. */
export const Default: Story = {
  decorators: decorators(),
};

/** The signed-in branch, which is the only one that reaches the account-page section. */
export const WithAccount: Story = {
  decorators: decorators(stubHubHttpClient({ email: 'someone@example.com', emailVerified: true })),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(async () => expect(canvas.getByText('someone@example.com')).toBeInTheDocument(), { timeout: 20_000 });
    await expect(canvas.getByRole('button', { name: 'Open account page' })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Delete account' })).toBeInTheDocument();
  },
};

/** An unverified email offers the resend action instead of the verified check. */
export const UnverifiedEmail: Story = {
  decorators: decorators(stubHubHttpClient({ email: 'unverified@example.com', emailVerified: false })),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(
      async () => expect(canvas.getByRole('button', { name: 'Resend verification email' })).toBeInTheDocument(),
      {
        timeout: 20_000,
      },
    );
  },
};

/** An account made elsewhere in the app, here by a contributed row, replaces the request form without a reload. */
export const AccountMissing: Story = {
  decorators: decorators(accountlessHubHttpClient(), [
    Capability.contribute(Capabilities.ReactSurface, [
      Surface.create({
        id: 'getAccount',
        filter: Surface.makeFilter(ClientSurface.AccountMissing),
        component: GetAccountField,
      }),
    ]),
  ]),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = await canvas.findByRole('button', { name: 'Get account' }, { timeout: 20_000 });
    await userEvent.click(button);
    await expect(await canvas.findByText(TEST_ACCOUNT.email)).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: 'Get account' })).toBeNull();
  },
};
