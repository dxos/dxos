//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useSyncExternalStore } from 'react';
import { expect, within } from 'storybook/test';

import * as Hooks from '@dxos/app-framework/Hooks';
import { withPluginManager } from '@dxos/app-framework/testing';
import { Obj, Ref } from '@dxos/echo';
import { AccessToken, Connection } from '@dxos/link';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientPlugin from '@dxos/plugin-client/ClientPlugin';
import { initializeIdentity } from '@dxos/plugin-client/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import { Dnd } from '@dxos/react-ui-dnd';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { QA_CONNECTOR_ID } from '../../connection.ts';
import { DashboardArticle } from './DashboardArticle.tsx';

type StoryArgs = { url?: string };

const DefaultStory = (_: StoryArgs) => {
  const client = Hooks.useCapability(ClientCapabilities.Client);
  const [space] = useSyncExternalStore(
    (onChange) => {
      const subscription = client.spaces.subscribe(onChange);
      return () => subscription.unsubscribe();
    },
    () => client.spaces.get(),
  );
  // The client makes its first space after the plugins are up.
  return space ? (
    <Dnd.Root>
      <DashboardArticle role='article' design='overview' db={space.db} />
    </Dnd.Root>
  ) : (
    <></>
  );
};

/** The container over a real space; what a service's results look like is in the stories of `Dashboard`. */
const meta = {
  title: 'plugins/plugin-qa/containers/DashboardArticle',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withPluginManager<StoryArgs>(({ args: { url } }) => ({
      plugins: [
        ...CorePlugins.make(),
        ClientPlugin.make({
          types: [AccessToken.AccessToken, Connection.Connection],
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              yield* initializeIdentity(client);
              const [space] = client.spaces.get();
              yield* Effect.promise(() => space.waitUntilReady());
              if (url) {
                const accessToken = space.db.add(
                  Obj.make(AccessToken.AccessToken, { source: new URL(url).host, account: url, token: 'story' }),
                );
                space.db.add(
                  Connection.make({
                    name: 'QA service',
                    connectorId: QA_CONNECTOR_ID,
                    accessToken: Ref.make(accessToken),
                  }),
                );
              }
            }),
        }),
      ],
    })),
  ],
  parameters: { layout: 'fullscreen', translations },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(/connect/i, undefined, { timeout: 10_000 }),
    ).toBeInTheDocument();
  },
};

/** A connection to a service that is not there. */
export const Unreachable: Story = {
  args: { url: 'https://qa.invalid' },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole('button', { name: 'Retry' }, { timeout: 10_000 }),
    ).toBeInTheDocument();
  },
};
