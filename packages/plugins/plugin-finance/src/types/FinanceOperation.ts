//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import { Collection, Database, DXN, Feed, Ref } from '@dxos/echo';

import * as Finance from './Finance.ts';

/** Find-or-create an Instrument keyed by a foreign id. */
export const MaterializeInstrument = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.finance.materializeInstrument'),
    name: 'Materialize instrument',
    description:
      'Find or create a tradable Instrument keyed by a foreign id (ticker/<exchange>, isin, ibkr.com conid); idempotent. With no instrument under any of the keys, the one instrument with the same symbol and no conflicting exchange, currency or asset class is taken and gains the keys.',
    icon: 'ph--chart-line-up--regular',
  },
  input: Schema.Struct({
    key: Finance.ForeignKey,
    name: Schema.optional(Schema.String),
    symbol: Schema.String,
    exchange: Schema.optional(Schema.String),
    assetClass: Schema.optional(Finance.AssetClass),
    currency: Schema.optional(Schema.String),
    extraKeys: Schema.optional(Schema.Array(Finance.ForeignKey)),
  }),
  output: Schema.Struct({
    instrument: Ref.Ref(Finance.Instrument),
    created: Schema.Boolean,
  }),
  services: [Database.Service],
});

/** Fetches a compact fundamentals snapshot for an Instrument from SEC EDGAR. */
export const GetInstrumentFundamentals = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.finance.getInstrumentFundamentals'),
    name: 'Get instrument fundamentals',
    description:
      'Fetch filing-based fundamentals for a tradable Instrument from SEC EDGAR company facts; with a price, also market cap, P/E and P/B.',
    icon: 'ph--chart-bar--regular',
  },
  input: Schema.Struct({
    instrument: Ref.Ref(Finance.Instrument),
    price: Schema.optional(Schema.Number).annotate({
      description: 'Market price per share, for valuation multiples.',
    }),
  }),
  output: Finance.FundamentalsSnapshot,
  services: [Database.Service],
});

/** One transaction as a statement, receipt or notification states it. */
export const TransactionInput = Schema.Struct({
  kind: Finance.TransactionKind,
  date: Schema.String.annotate({ description: 'ISO date (YYYY-MM-DD) or date-time.' }),
  amount: Schema.Number.annotate({
    description: 'Cash effect in `currency`: negative for money leaving the account (buys, fees, payments).',
  }),
  currency: Schema.String.annotate({ description: 'ISO 4217 code, e.g. USD.' }),
  symbol: Schema.optional(Schema.String),
  exchange: Schema.optional(Schema.String),
  quantity: Schema.optional(Schema.Number),
  price: Schema.optional(Schema.Number),
  commission: Schema.optional(Schema.Number),
  counterparty: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  /** The source's own id for the row (statement line, confirmation number), which makes re-imports idempotent. */
  id: Schema.optional(Schema.String),
});
export type TransactionInput = Schema.Schema.Type<typeof TransactionInput>;

/** The account a batch of transactions belongs to. */
export const AccountInput = Schema.Struct({
  name: Schema.String,
  institution: Schema.String,
  number: Schema.optional(Schema.String),
  currency: Schema.optional(Schema.String),
  kind: Schema.optional(Finance.AccountKind),
});
export type AccountInput = Schema.Schema.Type<typeof AccountInput>;

/** Records transactions read from a document (broker statement, bank notification, receipt). */
export const AddTransactions = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.finance.addTransactions'),
    name: 'Add transactions',
    description:
      "Record transactions read from a statement, report or notification, in a portfolio, under an account. Rows are stored in the account's own feed; rows already recorded are skipped. The account is matched by number, else by institution and name, and gains a number it lacked.",
    icon: 'ph--receipt--regular',
  },
  input: Schema.Struct({
    portfolio: Schema.optional(Ref.Ref(Finance.Portfolio)).annotate({
      description:
        'Portfolio the account belongs to; omitted, the account is looked for, or made, outside any portfolio.',
    }),
    account: Schema.optional(AccountInput).annotate({
      description: "The account whose feed records the rows; omitted, they go to the portfolio's Unassigned account.",
    }),
    transactions: Schema.Array(TransactionInput),
  }),
  output: Schema.Struct({
    added: Schema.Number,
    skipped: Schema.Number,
    account: Schema.optional(Ref.Ref(Finance.Account)),
    accountCreated: Schema.optional(Schema.Boolean).annotate({
      description: 'True when no existing account matched and one was created.',
    }),
    accountEnriched: Schema.optional(Schema.Array(Schema.String)).annotate({
      description: 'Fields the matched account lacked and gained from this call (number, institution, currency, kind).',
    }),
    warnings: Schema.optional(Schema.Array(Schema.String)).annotate({
      description: 'Set when a created account shares a number or name with an existing one: a likely duplicate.',
    }),
  }),
  types: [Finance.Transaction, Finance.Account, Finance.Instrument, Finance.Portfolio],
  services: [Database.Service, Operation.Service],
});

/** A row of an imported statement that could not be read. */
export const StatementError = Schema.Struct({
  line: Schema.Number.annotate({ description: '1-based line in the file.' }),
  reason: Schema.String,
});
export type StatementError = Schema.Schema.Type<typeof StatementError>;

/** Imports a broker or bank CSV statement into a portfolio; re-importing the same file adds nothing. */
export const ImportStatement = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.finance.importStatement'),
    name: 'Import statement',
    description:
      'Import a broker or bank CSV statement into a portfolio, under an account. Rows already imported are skipped; unreadable rows are reported by line.',
    icon: 'ph--file-csv--regular',
  },
  input: Schema.Struct({
    portfolio: Ref.Ref(Finance.Portfolio),
    account: Schema.optional(Schema.String).annotate({
      description: "Account name for every row; omitted, the file's account column names it, else rows have none.",
    }),
    fileName: Schema.String,
    content: Schema.String.annotate({ description: 'The CSV text.' }),
  }),
  output: Schema.Struct({
    added: Schema.Number,
    skipped: Schema.Number,
    errors: Schema.Array(StatementError),
  }),
  types: [Finance.Transaction, Finance.Account, Finance.Instrument, Finance.Portfolio],
  services: [Database.Service, Operation.Service],
});

/** Brings the space's cache of daily closes up to yesterday for every instrument it holds. */
export const RefreshPriceHistory = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.finance.refreshPriceHistory'),
    name: 'Refresh price history',
    description:
      'Cache daily closes for every instrument the space holds, and the FX rates its portfolios need, up to yesterday, fetching only days not cached yet. Safe to run daily.',
    icon: 'ph--arrows-clockwise--regular',
  },
  input: Schema.Struct({
    since: Schema.optional(Schema.String).annotate({
      description: 'ISO day to cache instruments from when the ledger gives no earlier day (default a year ago).',
    }),
  }),
  output: Schema.Struct({
    listings: Schema.Number.annotate({ description: 'Instruments and FX pairs checked.' }),
    added: Schema.Number.annotate({ description: 'Daily closes added to the cache.' }),
    failed: Schema.Array(Schema.Struct({ symbol: Schema.String, reason: Schema.String })),
  }),
  types: [Finance.Instrument, Finance.Observation, Finance.Portfolio, Finance.Transaction, Finance.Lot, Feed.Feed],
  services: [Database.Service, Operation.Service],
});

/** Summarizes a portfolio: holdings by instrument, cash, allocation and the latest valuation, in base currency. */
export const GetPortfolioSummary = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.finance.getPortfolioSummary'),
    name: 'Get portfolio summary',
    description:
      'Read a portfolio: holdings by instrument, allocation by asset class and currency, and its latest value.',
    icon: 'ph--chart-pie--regular',
  },
  input: Schema.Struct({
    portfolio: Ref.Ref(Finance.Portfolio),
  }),
  output: Schema.Struct({
    baseCurrency: Schema.String,
    total: Schema.Number.annotate({
      description:
        'Value of every account in the base currency: holdings plus cash. A reported valuation wins over one computed from holdings, so total can differ from invested + cash by what the ledger does not record.',
    }),
    invested: Schema.Number.annotate({
      description: 'Sum of the holdings in the base currency; the allocation weights are shares of it.',
    }),
    cash: Schema.optional(Schema.Number).annotate({
      description: 'Cash across the accounts in the base currency, when their valuations or ledgers state it.',
    }),
    holdings: Schema.Array(
      Schema.Struct({
        symbol: Schema.String,
        quantity: Schema.Number,
        value: Schema.Number.annotate({ description: "Market value in the holding's own currency." }),
        baseValue: Schema.Number.annotate({ description: 'Market value in the base currency.' }),
        costBasis: Schema.optional(Schema.Number),
        unrealizedPnl: Schema.optional(Schema.Number),
        currency: Schema.String,
        unpriced: Schema.optional(
          Schema.Boolean.pipe(
            Schema.annotate({ description: 'No price is known, so value 0 means not valued, not worthless.' }),
          ),
        ),
      }),
    ),
    allocation: Schema.Array(Schema.Struct({ group: Schema.String, value: Schema.Number, weight: Schema.Number })),
    transactions: Schema.Number.annotate({
      description: "Transactions in the feeds of the portfolio's accounts.",
    }),
    orphanedTransactions: Schema.optional(Schema.Number).annotate({
      description:
        "Transactions left in the portfolio's legacy feed because their account no longer exists. Counted in no total; RemoveOrphanedRows deletes them.",
    }),
    orphanedValuations: Schema.optional(Schema.Number).annotate({
      description:
        "Valuations left in the portfolio's legacy feed because their account no longer exists. Counted in no total.",
    }),
    valuedAt: Schema.optional(Schema.String),
  }),
  types: [
    Finance.Portfolio,
    Finance.Lot,
    Finance.Instrument,
    Finance.Transaction,
    Finance.Valuation,
    Finance.Observation,
  ],
  services: [Database.Service],
});

/** Deletes the rows of a portfolio's feed whose account no longer exists. */
export const RemoveOrphanedRows = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.finance.removeOrphanedRows'),
    name: 'Remove orphaned rows',
    description:
      "Delete the transactions and valuations left in a portfolio's legacy feed whose account no longer exists (GetPortfolioSummary reports them as orphaned). They already count in no total; run this only when the user asks to clean them up.",
    icon: 'ph--broom--regular',
  },
  input: Schema.Struct({
    portfolio: Ref.Ref(Finance.Portfolio),
  }),
  output: Schema.Struct({
    transactions: Schema.Number,
    valuations: Schema.Number,
  }),
  types: [Finance.Portfolio, Finance.Account, Finance.Transaction, Finance.Valuation, Feed.Feed],
  services: [Database.Service],
}).pipe(Operation.mutation('destructive'));

/** Moves an account, with its feed and lots, to another portfolio. */
export const MoveAccount = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.finance.moveAccount'),
    name: 'Move account',
    description:
      "Move an account to another portfolio. The account owns its history — its feed of transactions and valuations, and its lots — so all of it moves with it. Use it to merge portfolios, including a connector's: the connector keeps syncing the moved account.",
    icon: 'ph--arrows-left-right--regular',
  },
  input: Schema.Struct({
    account: Ref.Ref(Finance.Account),
    portfolio: Ref.Ref(Finance.Portfolio).annotate({ description: 'The portfolio to move the account to.' }),
  }),
  output: Schema.Struct({
    moved: Schema.Boolean.annotate({ description: 'False when the account was already in the portfolio.' }),
    from: Schema.optional(Ref.Ref(Finance.Portfolio)),
    lots: Schema.Number.annotate({ description: 'Lots the account holds.' }),
    transactions: Schema.Number.annotate({ description: "Transactions in the account's feed." }),
    valuations: Schema.Number.annotate({ description: "Valuations in the account's feed." }),
  }),
  types: [Finance.Portfolio, Finance.Account, Finance.Lot, Finance.Transaction, Finance.Valuation, Feed.Feed],
  services: [Database.Service],
});

/** Moves every account of a portfolio into another, with a connector's binding, and deletes the emptied portfolio. */
export const MergePortfolio = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.finance.mergePortfolio'),
    name: 'Merge portfolio',
    description:
      "Merge a portfolio into another and delete it: every account moves with its history and lots, and a connector's binding and raw reports move too, so its sync keeps writing to the target. Refused, changing nothing, when the two are synced by different connectors.",
    icon: 'ph--arrows-merge--regular',
  },
  input: Schema.Struct({
    source: Ref.Ref(Finance.Portfolio).annotate({ description: 'The portfolio to empty and delete.' }),
    target: Ref.Ref(Finance.Portfolio).annotate({ description: 'The portfolio that receives everything.' }),
  }),
  output: Schema.Struct({
    merged: Schema.Boolean,
    conflict: Schema.optional(Schema.Literals(['same-portfolio', 'connector'])).annotate({
      description: 'Why nothing was merged: both refs name one portfolio, or the two have different connectors.',
    }),
    accounts: Schema.Number.annotate({ description: 'Accounts moved.' }),
    lots: Schema.Number.annotate({
      description: 'Lots that named the source portfolio itself and now name the target.',
    }),
    connector: Schema.optional(Schema.String).annotate({ description: 'The connector the target now syncs with.' }),
  }),
  types: [
    Finance.Portfolio,
    Finance.Account,
    Finance.Lot,
    Finance.Transaction,
    Finance.Valuation,
    Feed.Feed,
    Collection.Collection,
  ],
  services: [Database.Service],
}).pipe(Operation.mutation('destructive'));

/** Folds a duplicate instrument into another. */
export const MergeInstruments = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.finance.mergeInstruments'),
    name: 'Merge instruments',
    description:
      'Fold a duplicate instrument into the one to keep, for one security registered twice: lots and transactions that name the duplicate name the kept one, its identifiers carry over, and the duplicate is deleted. Its cached prices are dropped; RefreshPriceHistory fetches them again.',
    icon: 'ph--arrows-merge--regular',
  },
  input: Schema.Struct({
    keep: Ref.Ref(Finance.Instrument),
    duplicate: Ref.Ref(Finance.Instrument).annotate({ description: 'The instrument to fold in and delete.' }),
  }),
  output: Schema.Struct({
    merged: Schema.Boolean.annotate({ description: 'False when both refs name one instrument.' }),
    lots: Schema.Number.annotate({ description: 'Lots repointed.' }),
    transactions: Schema.Number.annotate({ description: 'Transactions repointed.' }),
  }),
  types: [Finance.Instrument, Finance.Account, Finance.Lot, Finance.Transaction, Feed.Feed, Collection.Collection],
  services: [Database.Service],
}).pipe(Operation.mutation('destructive'));
