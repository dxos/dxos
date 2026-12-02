//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import * as Credential from '@dxos/compute/Credential';
import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Feed, Ref } from '@dxos/echo';
import * as Finance from '@dxos/plugin-finance/Finance';

import * as Ibkr from './Ibkr.ts';

/** What materializing one report into the finance model changed. */
export const MaterializeSummary = Schema.Struct({
  accounts: Schema.Number.annotate({ description: 'Accounts the report covers.' }),
  lots: Schema.Number.annotate({ description: 'Lots created or updated.' }),
  removedLots: Schema.Number.annotate({ description: 'Open lots no longer held, removed.' }),
  transactions: Schema.Number.annotate({ description: 'Trades and cash transactions newly recorded.' }),
  valuations: Schema.Number.annotate({ description: 'Daily account valuations newly recorded.' }),
});
export type MaterializeSummary = Schema.Schema.Type<typeof MaterializeSummary>;

const ReportCounts = Schema.Struct({
  fetchedAt: Schema.String,
  positions: Schema.Number,
  trades: Schema.Number,
  cash: Schema.Number,
  materialized: MaterializeSummary,
});

const LedgerTypes = [
  Feed.Feed,
  Ibkr.Report,
  Finance.Portfolio,
  Finance.Account,
  Finance.Instrument,
  Finance.Lot,
  Finance.Transaction,
  Finance.Valuation,
];

/** Fetches a fresh Flex report into the portfolio's feed and materializes it; driven by the daily timer trigger. */
export const SyncPortfolioReport = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.ibkr.syncPortfolioReport'),
    name: 'Sync IBKR portfolio',
    description:
      'Fetch the latest Interactive Brokers Flex report into the portfolio and update its accounts, lots, transactions and valuations.',
    icon: 'ph--arrows-clockwise--regular',
  },
  input: Schema.Struct({
    portfolio: Ref.Ref(Finance.Portfolio).annotate({
      description: 'Interactive Brokers portfolio (a Finance Portfolio with connector "ibkr") to sync.',
    }),
  }),
  output: ReportCounts,
  types: LedgerTypes,
  services: [Credential.CredentialsService, Database.Service, Operation.Service],
});

/** Stores a manually supplied raw Flex report XML in the portfolio's feed and materializes it, without calling IBKR. */
export const ImportPortfolioReport = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.ibkr.importPortfolioReport'),
    name: 'Import IBKR report',
    description:
      'Store a raw Interactive Brokers Flex report XML in the portfolio and update its accounts, lots, transactions and valuations, without calling IBKR.',
    icon: 'ph--upload-simple--regular',
  },
  input: Schema.Struct({
    portfolio: Ref.Ref(Finance.Portfolio).annotate({
      description: 'Interactive Brokers portfolio (a Finance Portfolio with connector "ibkr") to import into.',
    }),
    /** Raw Flex Web Service `<FlexQueryResponse>` document. */
    xml: Schema.String,
  }),
  output: ReportCounts,
  types: LedgerTypes,
  services: [Database.Service, Operation.Service],
});

/** Materializes a stored report (by default the latest) into the portfolio's finance objects. */
export const MaterializeReport = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.ibkr.materializeReport'),
    name: 'Materialize IBKR report',
    description:
      'Update the portfolio’s accounts, instruments, lots, transactions and valuations from a stored Flex report.',
    icon: 'ph--stack--regular',
  },
  input: Schema.Struct({
    portfolio: Ref.Ref(Finance.Portfolio).annotate({
      description: 'Interactive Brokers portfolio (a Finance Portfolio with connector "ibkr") to update.',
    }),
    report: Schema.optional(Ref.Ref(Ibkr.Report)).annotate({
      description: 'When set, materialize this report instead of the latest one in the portfolio feed.',
    }),
  }),
  output: MaterializeSummary,
  types: LedgerTypes,
  services: [Database.Service, Operation.Service],
});

/** Returns the open positions and cash balances from the portfolio's most recent stored report. */
export const GetPortfolio = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.ibkr.getPortfolio'),
    name: 'Get IBKR portfolio',
    description: 'Read the current Interactive Brokers open positions and cash balances from the latest sync.',
    icon: 'ph--chart-pie--regular',
  },
  input: Schema.Struct({
    portfolio: Schema.optional(Ref.Ref(Finance.Portfolio)).annotate({
      description: 'Portfolio to read; omitted, the first Interactive Brokers portfolio in the space.',
    }),
  }),
  output: Schema.Struct({
    fetchedAt: Schema.optional(Schema.String),
    positions: Schema.Array(Ibkr.Position),
    cash: Schema.Array(Ibkr.Cash),
  }),
  types: [Finance.Portfolio, Ibkr.Report],
  services: [Database.Service],
});

/** Returns the last week of trades from the portfolio's most recent stored report. */
export const GetTrades = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.ibkr.getTrades'),
    name: 'Get IBKR trades',
    description: 'Read the Interactive Brokers trades of the last 7 days from the latest sync.',
    icon: 'ph--receipt--regular',
  },
  input: Schema.Struct({
    portfolio: Schema.optional(Ref.Ref(Finance.Portfolio)).annotate({
      description: 'Portfolio to read; omitted, the first Interactive Brokers portfolio in the space.',
    }),
  }),
  output: Schema.Struct({
    fetchedAt: Schema.optional(Schema.String),
    trades: Schema.Array(Ibkr.Trade),
  }),
  types: [Finance.Portfolio, Ibkr.Report],
  services: [Database.Service],
});
