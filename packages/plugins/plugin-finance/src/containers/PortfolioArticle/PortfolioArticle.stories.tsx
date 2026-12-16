//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';
import { expect, within } from 'storybook/test';

import { withPluginManager } from '@dxos/app-framework/testing';
import { Feed, Filter } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import { useSpaces } from '@dxos/react-client/echo';
import { Dnd } from '@dxos/react-ui-dnd';
import { Loading, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';
import { Finance } from '#types';

import { makeSamplePortfolio } from '../../testing/sample.ts';
import { seedSamplePortfolio } from '../../testing/seed.ts';
import { PortfolioArticle } from './PortfolioArticle.tsx';

// A generated portfolio of fictional accounts, written to the space as Finance objects. Weekly valuations (the
// dashboard carries each forward) keep the seed small enough to load inside the play-test timeout.
const sample = makeSamplePortfolio();
const weekly = {
  ...sample,
  valuations: sample.valuations.filter((valuation) => new Date(`${valuation.date}T00:00:00Z`).getUTCDay() === 5),
};
const DefaultStory = () => {
  const [space] = useSpaces();
  const [portfolio] = useQuery(space?.db, Filter.type(Finance.Portfolio));
  if (!portfolio) {
    return <Loading />;
  }
  return (
    <Dnd.Root>
      <PortfolioArticle role='article' attendableId='story' subject={portfolio} />
    </Dnd.Root>
  );
};

const meta = {
  title: 'plugins/plugin-finance/PortfolioArticle',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withPluginManager({
      plugins: [
        ...CorePlugins.make(),
        ClientPlugin.make({
          types: [
            Feed.Feed,
            Finance.Account,
            Finance.Instrument,
            Finance.Lot,
            Finance.Portfolio,
            Finance.Transaction,
            Finance.Valuation,
          ],
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              yield* initializeIdentity(client);
              const [space] = client.spaces.get();
              yield* Effect.promise(() => space.waitUntilReady());
              yield* Effect.promise(() => seedSamplePortfolio(space.db, weekly, { name: 'Household' }));
            }),
        }),
      ],
    }),
  ],
  parameters: { layout: 'fullscreen', translations },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const holdings = await canvas.findByTestId('finance.dashboard.holdings', {}, { timeout: 30_000 });
    await expect(holdings).toBeVisible();
  },
};
