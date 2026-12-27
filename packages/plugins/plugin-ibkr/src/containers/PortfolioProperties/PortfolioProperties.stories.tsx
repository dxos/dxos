//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import * as Operation from '@dxos/compute/Operation';
import * as Trigger from '@dxos/compute/Trigger';
import { Feed, Filter } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import * as Finance from '@dxos/plugin-finance/Finance';
import { useClientStory, withClientProvider } from '@dxos/react-client/testing';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { IBKR_CONNECTOR_ID } from '../../constants.ts';
import { PortfolioProperties } from './PortfolioProperties.tsx';

const DefaultStory = () => {
  const { space } = useClientStory();
  const [portfolio] = useQuery(space?.db, Filter.type(Finance.Portfolio));
  if (!portfolio) {
    return <Loading />;
  }
  return <PortfolioProperties subject={portfolio} />;
};

const meta = {
  title: 'plugins/plugin-ibkr/PortfolioProperties',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'column' }),
    withClientProvider({
      createIdentity: true,
      createSpace: true,
      types: [Finance.Portfolio, Feed.Feed, Trigger.Trigger, Operation.PersistentOperation],
      onCreateSpace: async ({ space }) => {
        space.db.add(Finance.makePortfolio({ name: 'Story portfolio', connector: IBKR_CONNECTOR_ID }));
      },
    }),
  ],
  parameters: { layout: 'fullscreen', translations },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
