//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import { Feed, Filter, Obj } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import * as Finance from '@dxos/plugin-finance/Finance';
import { useClientStory, withClientProvider } from '@dxos/react-client/testing';
import { translations as tableTranslations } from '@dxos/react-ui-table/translations';
import { Loading, withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';
import { Ibkr } from '#types';

import { IBKR_CONNECTOR_ID } from '../../constants.ts';
import { PortfolioReports } from './PortfolioReports.tsx';

// Mirrors live Flex output: no levelOfDetail attribute — the aggregate row per instrument has an
// empty openDateTime, and each tax-lot row carries its own. Symbols/amounts are fictional.
const SAMPLE_XML = `<FlexQueryResponse queryName="Composer" type="AF">
<FlexStatements count="1">
<FlexStatement accountId="U0000001" fromDate="20250101" toDate="20251231">
<AccountInformation accountId="U0000001" currency="USD" />
<OpenPositions>
<OpenPosition currency="USD" symbol="ACME" conid="1000001" listingExchange="NASDAQ" position="15" markPrice="200" positionValue="3000" costBasisPrice="160" costBasisMoney="2400" fifoPnlUnrealized="600" openDateTime="" />
<OpenPosition currency="USD" symbol="ACME" conid="1000001" listingExchange="NASDAQ" position="10" markPrice="200" positionValue="2000" costBasisMoney="1500" fifoPnlUnrealized="500" openDateTime="20240115;120000" originatingTransactionID="5001" />
<OpenPosition currency="USD" symbol="ACME" conid="1000001" listingExchange="NASDAQ" position="5" markPrice="200" positionValue="1000" costBasisMoney="900" fifoPnlUnrealized="100" openDateTime="20250820;120000" originatingTransactionID="5002" />
<OpenPosition currency="EUR" fxRateToBase="1.1" symbol="GLBX" conid="1000002" listingExchange="IBIS" position="8" markPrice="50" positionValue="400" costBasisPrice="55" costBasisMoney="440" fifoPnlUnrealized="-40" openDateTime="" />
<OpenPosition currency="EUR" fxRateToBase="1.1" symbol="GLBX" conid="1000002" listingExchange="IBIS" position="8" markPrice="50" positionValue="400" costBasisMoney="440" fifoPnlUnrealized="-40" openDateTime="20250610;100000" originatingTransactionID="5003" />
</OpenPositions>
<Trades>
<Trade currency="USD" symbol="ACME" transactionID="5001" tradeDate="20240115" buySell="BUY" quantity="10" tradePrice="150" ibCommission="-1" />
<Trade currency="USD" symbol="WIDG" transactionID="5010" tradeDate="20260521" buySell="SELL" quantity="-4" tradePrice="200" ibCommission="-1" />
<Lot currency="USD" symbol="WIDG" transactionID="5010" openDateTime="20240301" tradeDate="20260521" quantity="-4" cost="700" proceeds="900" fifoPnlRealized="200" />
</Trades>
<CashReport>
<CashReportCurrency currency="USD" endingCash="1000" />
<CashReportCurrency currency="EUR" endingCash="500" />
<CashReportCurrency currency="BASE_SUMMARY" endingCash="1550" />
</CashReport>
</FlexStatement>
</FlexStatements>
</FlexQueryResponse>`;

const DefaultStory = () => {
  const { space } = useClientStory();
  const [portfolio] = useQuery(space?.db, Filter.type(Finance.Portfolio));
  if (!portfolio) {
    return <Loading />;
  }
  return <PortfolioReports role='article' portfolio={portfolio} />;
};

const meta = {
  title: 'plugins/plugin-ibkr/PortfolioReports',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withRegistry,
    withClientProvider({
      createIdentity: true,
      createSpace: true,
      types: [Finance.Portfolio, Feed.Feed, Ibkr.Report],
      onCreateSpace: async ({ space }) => {
        const portfolio = space.db.add(
          Finance.makePortfolio({ name: 'Interactive Brokers', connector: IBKR_CONNECTOR_ID }),
        );
        const feed = await portfolio.feed?.load();
        if (!feed) {
          return;
        }
        await space.db.appendToFeed(feed, [
          Obj.make(Ibkr.Report, { xml: SAMPLE_XML, fetchedAt: '2026-06-12T06:00:00.000Z' }),
          Obj.make(Ibkr.Report, { xml: SAMPLE_XML, fetchedAt: '2026-06-13T06:00:00.000Z' }),
        ]);
      },
    }),
  ],
  parameters: { layout: 'fullscreen', translations: [...translations, ...tableTranslations] },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
