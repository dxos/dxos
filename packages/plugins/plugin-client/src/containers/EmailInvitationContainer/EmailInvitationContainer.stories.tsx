//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';
import { expect, userEvent, within } from 'storybook/test';

import * as Capability from '@dxos/app-framework/Capability';
import * as ProcessManagerPlugin from '@dxos/app-framework/ProcessManagerPlugin';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as Account from '@dxos/app-toolkit/Account';
import { useSpaces } from '@dxos/react-client/echo';
import { Form } from '@dxos/react-ui-form';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import * as ClientPlugin from '#meta';
import { initializeIdentity } from '#testing';
import { translations } from '#translations';
import { ClientCapabilities } from '#types';

import { EmailInvitationContainer } from './EmailInvitationContainer.tsx';

/** A Hub where nobody else has an account yet, and which issues one invitation. */
const createHub = () => {
  let issued = false;
  const hub = Account.createHubClient('https://hub.example.com/');
  hub.getAccount = async () => ({
    identityDid: 'did:halo:me',
    email: 'me@example.com',
    emailVerified: true,
    createdAt: new Date(0).toISOString(),
    invitationsRemaining: 1,
  });
  hub.checkEmailExists = async () => ({ exists: false });
  hub.issueAccountInvitation = async () => {
    if (issued) {
      throw new Error('offline');
    }
    issued = true;
    return { code: 'XK4F9P2A' };
  };
  return hub;
};

const DefaultStory = () => {
  const [space] = useSpaces();
  if (!space) {
    return null;
  }

  return (
    <Form.Root variant='settings'>
      <Form.Viewport>
        <Form.Content>
          <EmailInvitationContainer
            space={space}
            createLink={async () => ({
              link: 'https://composer.space/?spaceInvitationCode=space',
              cancel: () => Promise.reject(new Error('offline')),
            })}
          />
        </Form.Content>
      </Form.Viewport>
    </Form.Root>
  );
};

const meta = {
  title: 'plugins/plugin-client/containers/EmailInvitationContainer',
  component: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'column' }),
    withPluginManager(() => ({
      capabilities: [Capability.contribute(ClientCapabilities.HubHttpClient, createHub())],
      plugins: [
        ClientPlugin.make({
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              yield* initializeIdentity(client);
            }),
        }),
        ProcessManagerPlugin.make(),
      ],
    })),
  ],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Test: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const email = await canvas.findByTestId('emailInvitation.email', undefined, { timeout: 10_000 });
    await userEvent.type(email, 'guest@example.com{Enter}');
    await expect(await canvas.findByTestId('emailInvitation.link')).toHaveValue(
      'https://composer.space/?spaceInvitationCode=space&accountInvitationCode=XK4F9P2A&email=guest%40example.com',
    );
    // A second press would spend another account invitation on the same person.
    await expect(canvas.getByTestId('emailInvitation.create')).toBeDisabled();

    await userEvent.type(email, 'x');
    await expect(canvas.queryByTestId('emailInvitation.link')).toBeNull();

    await userEvent.type(email, '{Enter}');
    await expect(await canvas.findByTestId('emailInvitation.error')).toHaveTextContent(/still active/);
  },
};
