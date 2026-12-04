//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as SampleSpace from '@dxos/app-toolkit/SampleSpace';
import { Collection, Database, Feed, Filter, Obj, Ref } from '@dxos/echo';

import { Finance } from '#types';

import { type SamplePortfolio, makeSamplePortfolio, seedSamplePortfolio } from '../../testing/index.ts';

/** Days of history behind the household portfolio: about three years, so every chart range has data. */
const HISTORY_DAYS = 1065;

const STATEMENT_SOURCE = 'statement.example.com';

/** The trading account's statement: rows as a broker reports them, by day offset from the reference date. */
const STATEMENT_ROWS: ReadonlyArray<
  Pick<Finance.Transaction, 'kind' | 'amount' | 'description'> & {
    readonly daysAgo: number;
    readonly symbol?: string;
    readonly quantity?: number;
    readonly price?: number;
  }
> = [
  { daysAgo: 30, kind: 'deposit', amount: 10_000, description: 'Wire from checking' },
  { daysAgo: 29, kind: 'buy', amount: -4_501, symbol: 'MSFT', quantity: 10, price: 450, description: 'Bought MSFT' },
  { daysAgo: 28, kind: 'buy', amount: -3_301, symbol: 'AAPL', quantity: 15, price: 220, description: 'Bought AAPL' },
  { daysAgo: 27, kind: 'buy', amount: -2_001, symbol: 'NVDA', quantity: 20, price: 100, description: 'Bought NVDA' },
  { daysAgo: 14, kind: 'sell', amount: 1_149, symbol: 'AAPL', quantity: -5, price: 230, description: 'Sold AAPL' },
  { daysAgo: 7, kind: 'dividend', amount: 8.3, symbol: 'MSFT', description: 'MSFT cash dividend' },
  { daysAgo: 7, kind: 'tax', amount: -1.25, symbol: 'MSFT', description: 'MSFT withholding tax' },
  { daysAgo: 1, kind: 'fee', amount: -3, description: 'Custody fee' },
];

export type Provides = {
  /** The long-running portfolio: brokerage, retirement and checking accounts with lots, transactions and valuations. */
  readonly household: Finance.Portfolio;
  /** A portfolio known only from one broker statement, so its positions come from trades alone. */
  readonly statement: Finance.Portfolio;
  /** The instruments both portfolios trade, by symbol. */
  readonly instruments: ReadonlyMap<string, Finance.Instrument>;
  /** The generated household data the portfolio was seeded from. */
  readonly sample: SamplePortfolio;
  /** The rows of the trading account's statement. */
  readonly statementRows: number;
};

/** Two portfolios and their instruments, so every finance surface has data to show. Spec: `CONTENT.md`. */
export const Partial: SampleSpace.Partial<Provides> = SampleSpace.partial('finance', {
  schemas: [
    Feed.Feed,
    Collection.Collection,
    Finance.Portfolio,
    Finance.Account,
    Finance.Instrument,
    Finance.Lot,
    Finance.Transaction,
    Finance.Valuation,
  ],
  run: () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const start = (yield* SampleSpace.daysAgo(HISTORY_DAYS)).slice(0, 10);
      const today = (yield* SampleSpace.daysAgo(0)).slice(0, 10);
      const sample = makeSamplePortfolio({ start, today });
      // Seeding appends to the portfolio's feed through the database's promise API.
      const household = yield* Effect.promise(() => seedSamplePortfolio(db, sample, { name: 'Household portfolio' }));
      const instruments = new Map(
        (yield* Effect.promise(() => db.query(Filter.type(Finance.Instrument)).run())).flatMap((instrument) =>
          instrument.symbol ? [[instrument.symbol, instrument] as const] : [],
        ),
      );

      const statement = yield* Database.add(Finance.makePortfolio({ name: 'Trading account', baseCurrency: 'USD' }));
      const trading = yield* Database.add(
        Obj.make(Finance.Account, {
          [Obj.Meta]: { keys: [{ source: STATEMENT_SOURCE, id: 'U4417' }] },
          [Obj.Parent]: statement,
          name: 'Trading',
          institution: 'Example Broker',
          kind: 'brokerage',
          number: 'U•••4417',
          currency: 'USD',
        }),
      );
      const rows = yield* Effect.forEach(STATEMENT_ROWS, (row, index) =>
        Effect.map(SampleSpace.daysAgo(row.daysAgo), (date) => {
          const instrument = row.symbol ? instruments.get(row.symbol) : undefined;
          return Finance.makeTransaction({
            key: { source: STATEMENT_SOURCE, id: `row-${index + 1}` },
            kind: row.kind,
            date: date.slice(0, 10),
            amount: row.amount,
            currency: 'USD',
            account: Ref.make(trading),
            ...(instrument ? { instrument: Ref.make(instrument) } : {}),
            ...(row.symbol ? { symbol: row.symbol } : {}),
            ...(row.quantity !== undefined ? { quantity: row.quantity } : {}),
            ...(row.price !== undefined ? { price: row.price } : {}),
            ...(row.description ? { description: row.description } : {}),
          });
        }),
      );
      const feed = yield* Effect.orDie(Database.load(statement.feed));
      yield* Database.appendToFeed(feed, rows);

      yield* SampleSpace.collection('Finance', [
        Ref.make(household),
        Ref.make(statement),
        ...[...instruments.values()].map((instrument) => Ref.make(instrument)),
      ]);
      return { household, statement, instruments, sample, statementRows: STATEMENT_ROWS.length };
    }),
});
