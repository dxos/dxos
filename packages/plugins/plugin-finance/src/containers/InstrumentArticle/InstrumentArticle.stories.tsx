//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';

import { withPluginManager } from '@dxos/app-framework/testing';
import { Feed, Filter } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import { useSpaces } from '@dxos/react-client/echo';
import { Loading, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';
import { Finance } from '#types';

import { seedSamplePortfolio } from '../../testing/index.ts';
import { InstrumentArticle } from './InstrumentArticle.tsx';

// Fictional instrument only — this is a public repo (never real holdings). FinancePlugin is intentionally
// not loaded: the OperationInvoker (from ProcessManagerPlugin) resolves, so GetInstrumentFundamentals
// fails fast with NoHandlerError (no SEC network call) and the panel renders its error state.
const DefaultStory = ({ symbol }: { symbol?: string }) => {
  const [space] = useSpaces();
  const instruments = useQuery(space?.db, Filter.type(Finance.Instrument));
  const instrument = symbol ? instruments.find((candidate) => candidate.symbol === symbol) : instruments[0];
  if (!instrument) {
    return <Loading />;
  }

  return <InstrumentArticle role='article' attendableId='story' subject={instrument} />;
};

const meta = {
  title: 'plugins/plugin-finance/InstrumentArticle',
  render: DefaultStory,
  parameters: { layout: 'fullscreen', translations },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  decorators: [
    withTheme(),
    withPluginManager({
      plugins: [
        ...CorePlugins.make(),
        ClientPlugin.make({
          types: [Finance.Instrument],
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              yield* initializeIdentity(client);
              const [space] = client.spaces.get();
              yield* Effect.promise(() => space.waitUntilReady());
              space.db.add(
                Finance.makeInstrument({
                  name: 'Acme Corp.',
                  symbol: 'ACME',
                  exchange: 'NASDAQ',
                  keys: [{ source: Finance.TRADINGVIEW_SOURCE, id: 'NASDAQ:ACME' }],
                }),
              );
              yield* Effect.promise(() => space.db.flush({ indexes: true }));
            }),
        }),
      ],
    }),
  ],
};

/** An instrument the sample household portfolio holds: the position, its value over time and its trades. */
export const Held: Story = {
  args: { symbol: 'AAPL' },
  decorators: [
    withTheme(),
    withPluginManager({
      plugins: [
        ...CorePlugins.make(),
        ClientPlugin.make({
          types: [
            Feed.Feed,
            Finance.Portfolio,
            Finance.Account,
            Finance.Instrument,
            Finance.Lot,
            Finance.Transaction,
            Finance.Valuation,
          ],
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              yield* initializeIdentity(client);
              const [space] = client.spaces.get();
              yield* Effect.promise(() => space.waitUntilReady());
              yield* Effect.promise(() => seedSamplePortfolio(space.db));
              yield* Effect.promise(() => space.db.flush({ indexes: true }));
            }),
        }),
      ],
    }),
  ],
};
