//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useEffect, useState } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { Feed } from '@dxos/echo';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { useSpaces } from '@dxos/react-client/echo';
import * as Dialog from '@dxos/react-ui/Dialog';
import { Loading, withLayout } from '@dxos/react-ui/testing';

import { EthereumOperationHandlerSet } from '#operations';
import { translations } from '#translations';

import { AddAccountDialog } from './AddAccountDialog.tsx';

const DefaultStory = () => {
  const [space] = useSpaces();
  const [portfolio, setPortfolio] = useState<Finance.Portfolio>();
  useEffect(() => {
    if (space && !portfolio) {
      setPortfolio(space.db.add(Finance.makePortfolio({ name: 'Story portfolio', baseCurrency: 'USD' })));
    }
  }, [space, portfolio]);

  return portfolio ? (
    <Dialog.Root defaultOpen>
      <AddAccountDialog portfolio={portfolio} />
    </Dialog.Root>
  ) : (
    <Loading />
  );
};

const meta = {
  title: 'plugins/plugin-ethereum/containers/AddAccountDialog',
  render: DefaultStory,
  decorators: [
    withLayout({ layout: 'fullscreen' }),
    withPluginManager({
      capabilities: [
        Capability.contribute(AppCapabilities.Translations, translations),
        Capability.contribute(Capabilities.OperationHandler, EthereumOperationHandlerSet),
      ],
      plugins: [
        ...CorePlugins.make(),
        StorybookPlugin.make({}),
        ClientPlugin.make({
          types: [Feed.Feed, Finance.Portfolio, Finance.Account],
          onClientInitialized: ({ client }) => Effect.asVoid(initializeIdentity(client)),
        }),
      ],
    }),
  ],
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
