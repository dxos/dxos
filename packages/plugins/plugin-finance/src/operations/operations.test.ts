//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import { readFileSync } from 'node:fs';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import * as Operation from '@dxos/compute/Operation';
import { Collection, Database, Feed, Filter, Obj, Query, Ref } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';

import { FinanceOperationHandlerSet } from '#operations';
import { Finance, FinanceOperation } from '#types';

import * as Ledger from '../ledger/Ledger.ts';

const TestLayer = AssistantTestLayer({
  operationHandlers: FinanceOperationHandlerSet,
  types: [
    Collection.Collection,
    Feed.Feed,
    Finance.Account,
    Finance.Instrument,
    Finance.Lot,
    Finance.Portfolio,
    Finance.Transaction,
    Finance.Valuation,
  ],
  disableLlmMemoization: true,
});

const statement: FinanceOperation.TransactionInput[] = [
  { kind: 'deposit', date: '2026-10-01', amount: 10_000, currency: 'USD', description: 'Wire in' },
  {
    kind: 'buy',
    date: '2026-10-02',
    amount: -4_501,
    currency: 'USD',
    symbol: 'msft',
    exchange: 'NASDAQ',
    quantity: 10,
    price: 450,
    commission: 1,
    id: 'T-1',
  },
  {
    kind: 'buy',
    date: '2026-10-02',
    amount: -4_501,
    currency: 'USD',
    symbol: 'MSFT',
    exchange: 'NASDAQ',
    quantity: 10,
    price: 450,
    commission: 1,
    id: 'T-2',
  },
  { kind: 'dividend', date: '2026-11-12', amount: 16.6, currency: 'USD', symbol: 'MSFT' },
  { kind: 'fee', date: '2026-11-30', amount: -5, currency: 'USD', description: 'Custody fee' },
];

const sampleStatement = readFileSync(new URL('../import/testing/sample-statement.csv', import.meta.url), 'utf8');

const account: FinanceOperation.AccountInput = {
  name: 'Brokerage',
  institution: 'Example Securities',
  number: '****4821',
  kind: 'brokerage',
};

describe('Finance operations', () => {
  describe('AddTransactions', () => {
    it.effect(
      'records a statement once, under one account, in the portfolio feed',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* Database.add(Finance.makePortfolio({ name: 'Brokerage', baseCurrency: 'USD' }));
          const first = yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(portfolio),
            account,
            transactions: statement,
          });
          // Two identical fills with distinct trade ids stay distinct.
          expect(first).toMatchObject({ added: 5, skipped: 0 });

          const again = yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(portfolio),
            account,
            transactions: statement,
          });
          expect(again).toMatchObject({ added: 0, skipped: 5 });

          const stored = yield* Ledger.items(portfolio, Finance.Transaction);
          expect(stored).toHaveLength(5);
          const accounts = yield* Database.query(Filter.type(Finance.Account)).run;
          expect(accounts.map((entry) => entry.name)).toEqual(['Brokerage']);
          expect(Obj.getParent(accounts[0])?.id).toBe(portfolio.id);

          // The symbol is materialized once and every MSFT row links to it.
          const instruments = yield* Database.query(Filter.type(Finance.Instrument)).run;
          expect(instruments.map((instrument) => instrument.symbol)).toEqual(['MSFT']);
          const linked = stored.filter((transaction) => transaction.instrument !== undefined);
          expect(linked).toHaveLength(3);
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );

    // An account made by hand under the portfolio carries no foreign key, yet is the account a statement names.
    it.effect(
      'records into an account made by hand under the portfolio',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* Database.add(Finance.makePortfolio({ name: 'Brokerage', baseCurrency: 'USD' }));
          const existing = yield* Database.add(
            Obj.make(Finance.Account, { [Obj.Parent]: portfolio, ...account, currency: 'USD' }),
          );
          const result = yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(portfolio),
            account,
            transactions: statement,
          });
          expect(result.account?.target?.id).toBe(existing.id);
          const accounts = yield* Database.query(Filter.type(Finance.Account)).run;
          expect(accounts.map((entry) => entry.id)).toEqual([existing.id]);
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );

    it.effect(
      'matches an account that had no number when a statement now states one',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* Database.add(Finance.makePortfolio({ name: 'Savings', baseCurrency: 'USD' }));
          const revolut = { name: 'Revolut Trading', institution: 'Revolut Securities Europe UAB' };
          const first = yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(portfolio),
            account: revolut,
            transactions: statement.slice(0, 1),
          });
          expect(first).toMatchObject({ added: 1, accountCreated: true });

          const second = yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(portfolio),
            account: { ...revolut, number: '31711542' },
            transactions: statement.slice(1),
          });
          expect(second).toMatchObject({ added: 4, accountCreated: false, accountEnriched: ['number'] });
          expect(second.warnings).toBeUndefined();
          expect(second.account?.target?.id).toBe(first.account?.target?.id);

          const accounts = yield* Database.query(Filter.type(Finance.Account)).run;
          expect(accounts).toHaveLength(1);
          expect(accounts[0].number).toBe('31711542');

          // The number alone now finds it, and a row recorded before the number was known is still skipped.
          const third = yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(portfolio),
            account: { name: 'Trading', institution: 'Revolut', number: '3171 1542' },
            transactions: statement.slice(0, 1),
          });
          expect(third).toMatchObject({ added: 0, skipped: 1, accountCreated: false });
          expect(yield* Database.query(Filter.type(Finance.Account)).run).toHaveLength(1);
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );

    it.effect(
      'matches an account whose institution a document spells differently',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* Database.add(Finance.makePortfolio({ name: 'Savings', baseCurrency: 'EUR' }));
          const first = yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(portfolio),
            account: { name: 'Portu', institution: 'WOOD Retail Investments a.s. (Portu)', number: '14910385' },
            transactions: statement.slice(0, 1),
          });
          const byNumber = yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(portfolio),
            account: { name: 'Portu investments', institution: 'WOOD Retail Investments a.s.', number: '14910385' },
            transactions: statement.slice(1, 2),
          });
          expect(byNumber).toMatchObject({ added: 1, accountCreated: false });
          expect(byNumber.account?.target?.id).toBe(first.account?.target?.id);

          // Without the number, the normalized institution and name still name it.
          const byName = yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(portfolio),
            account: { name: 'portu', institution: 'Wood  Retail Investments A.S.' },
            transactions: statement.slice(2, 3),
          });
          expect(byName).toMatchObject({ added: 1, accountCreated: false });

          const accounts = yield* Database.query(Filter.type(Finance.Account)).run;
          expect(accounts).toHaveLength(1);
          expect(accounts[0].institution).toBe('WOOD Retail Investments a.s. (Portu)');
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );

    it.effect(
      'warns when it creates an account that looks like an existing one',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* Database.add(Finance.makePortfolio({ name: 'Savings', baseCurrency: 'USD' }));
          yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(portfolio),
            account: { name: 'Trading', institution: 'XTB', number: '111' },
            transactions: statement.slice(0, 1),
          });
          // Two numbers tell two accounts apart, but the shared name is worth saying.
          const second = yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(portfolio),
            account: { name: 'Trading', institution: 'XTB', number: '222' },
            transactions: statement.slice(0, 1),
          });
          expect(second).toMatchObject({ added: 1, accountCreated: true });
          expect(second.warnings).toEqual([expect.stringContaining('shares its name with existing account "Trading"')]);

          // The same number under another portfolio is a separate account there, and is flagged.
          const other = yield* Database.add(Finance.makePortfolio({ name: 'Other', baseCurrency: 'USD' }));
          const third = yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(other),
            account: { name: 'XTB PLN', institution: 'XTB S.A.', number: '111' },
            transactions: statement.slice(0, 1),
          });
          expect(third.warnings).toEqual([expect.stringContaining('shares its number 111')]);
          expect(third.warnings?.[0]).toContain('in portfolio "Savings"');
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );
  });

  describe('ImportStatement', () => {
    it.effect(
      'imports a CSV statement once, reporting unreadable rows',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* Database.add(Finance.makePortfolio({ name: 'Brokerage', baseCurrency: 'USD' }));
          const input = {
            portfolio: Ref.make(portfolio),
            account: 'Brokerage',
            fileName: 'sample-statement.csv',
            content: sampleStatement,
          };
          const first = yield* Operation.invoke(FinanceOperation.ImportStatement, input);
          expect(first).toEqual({
            added: 7,
            skipped: 0,
            errors: [{ line: 9, reason: 'Unreadable date "2026-11-31".' }],
          });

          const again = yield* Operation.invoke(FinanceOperation.ImportStatement, input);
          expect(again).toMatchObject({ added: 0, skipped: 7 });

          const stored = yield* Ledger.items(portfolio, Finance.Transaction);
          expect(stored).toHaveLength(7);
          expect(stored.map((transaction) => transaction.amount).sort((a, b) => a - b)).toEqual([
            -4_501, -4_501, -5, -2.49, 16.6, 2_349, 10_000,
          ]);
          expect(Obj.getMeta(stored[0]).keys[0].source).toBe('statement.csv');

          const accounts = yield* Database.query(Filter.type(Finance.Account)).run;
          expect(accounts.map((entry) => entry.name)).toEqual(['Brokerage']);
          expect(stored.every((transaction) => transaction.account?.target?.id === accounts[0].id)).toBe(true);

          // The ISIN keys the instrument, so every MSFT row links to one.
          const instruments = yield* Database.query(Filter.type(Finance.Instrument)).run;
          expect(instruments.map((instrument) => instrument.symbol)).toEqual(['MSFT']);
          expect(stored.filter((transaction) => transaction.instrument !== undefined)).toHaveLength(5);
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );
  });

  describe('GetPortfolioSummary', () => {
    it.effect(
      'derives holdings and value from the trades of a portfolio that has no lots',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* Database.add(Finance.makePortfolio({ name: 'Brokerage', baseCurrency: 'USD' }));
          yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(portfolio),
            account,
            transactions: statement,
          });

          const summary = yield* Operation.invoke(FinanceOperation.GetPortfolioSummary, {
            portfolio: Ref.make(portfolio),
          });
          expect(summary.holdings).toEqual([
            expect.objectContaining({ symbol: 'MSFT', quantity: 20, value: 9_000, currency: 'USD' }),
          ]);
          // Cash 10,000 − 9,002 + 16.6 − 5, plus 20 shares at 450.
          expect(summary.total).toBeCloseTo(10_009.6);
          expect(summary.valuedAt).toBeUndefined();
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );

    it.effect(
      'sums open lots by instrument and weights them',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* Database.add(Finance.makePortfolio({ name: 'Brokerage', baseCurrency: 'USD' }));
          const msft = yield* Database.add(Finance.makeInstrument({ name: 'Microsoft', symbol: 'MSFT' }));
          const iwda = yield* Database.add(Finance.makeInstrument({ name: 'World', symbol: 'IWDA', currency: 'EUR' }));
          const lot = (instrument: Finance.Instrument, fields: Partial<Obj.MakeProps<typeof Finance.Lot>>) =>
            Database.add(
              Obj.make(Finance.Lot, {
                [Obj.Parent]: portfolio,
                portfolio: Ref.make(portfolio),
                instrument: Ref.make(instrument),
                symbol: instrument.symbol,
                quantity: 1,
                ...fields,
              }),
            );
          yield* lot(msft, { quantity: 10, value: 4_000, costBasis: 3_000, unrealizedPnl: 1_000, currency: 'USD' });
          yield* lot(msft, { quantity: 5, value: 2_000, costBasis: 2_100, unrealizedPnl: -100, currency: 'USD' });
          yield* lot(iwda, { quantity: 20, value: 1_000, currency: 'EUR', fxRate: 2 });
          yield* lot(msft, { quantity: 3, sold: '2026-01-01', realizedPnl: 50, currency: 'USD' });

          const summary = yield* Operation.invoke(FinanceOperation.GetPortfolioSummary, {
            portfolio: Ref.make(portfolio),
          });
          expect(summary.total).toBe(8_000);
          expect(summary.holdings).toEqual([
            {
              symbol: 'MSFT',
              quantity: 15,
              value: 6_000,
              baseValue: 6_000,
              costBasis: 5_100,
              unrealizedPnl: 900,
              currency: 'USD',
            },
            { symbol: 'IWDA', quantity: 20, value: 1_000, baseValue: 2_000, currency: 'EUR' },
          ]);
          expect(summary.invested).toBe(8_000);
          expect(summary.allocation).toEqual([
            { group: 'USD', value: 6_000, weight: 0.75 },
            { group: 'EUR', value: 2_000, weight: 0.25 },
          ]);
          expect(yield* Database.query(Query.select(Filter.type(Finance.Lot))).run).toHaveLength(4);
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );

    it.effect(
      'shows the positions of an account without lots beside the lots of another, and a total that adds up',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* Database.add(Finance.makePortfolio({ name: 'Savings', baseCurrency: 'USD' }));
          // Recorded from statements: no lots, so its position is what its trades imply.
          yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(portfolio),
            account,
            transactions: statement,
          });
          const synced = yield* Database.add(
            Finance.makeAccount({ [Obj.Parent]: portfolio, name: 'Synced', institution: 'Example Broker' }),
          );
          const iwda = yield* Database.add(Finance.makeInstrument({ name: 'World', symbol: 'IWDA', currency: 'EUR' }));
          yield* Database.add(
            Obj.make(Finance.Lot, {
              [Obj.Parent]: synced,
              account: Ref.make(synced),
              instrument: Ref.make(iwda),
              symbol: 'IWDA',
              quantity: 20,
              value: 1_000,
              currency: 'EUR',
              fxRate: 2,
            }),
          );
          yield* Database.flush();

          const summary = yield* Operation.invoke(FinanceOperation.GetPortfolioSummary, {
            portfolio: Ref.make(portfolio),
          });
          expect(summary.holdings).toEqual([
            expect.objectContaining({ symbol: 'MSFT', quantity: 20, value: 9_000, baseValue: 9_000 }),
            expect.objectContaining({ symbol: 'IWDA', quantity: 20, value: 1_000, baseValue: 2_000 }),
          ]);
          expect(summary.invested).toBe(11_000);
          expect(summary.allocation.map((slice) => slice.value)).toEqual([9_000, 2_000]);
          // Cash 10,000 − 9,002 + 16.6 − 5 in the statement account; the synced one holds none.
          expect(summary.cash).toBeCloseTo(1_009.6);
          expect(summary.total).toBeCloseTo(summary.invested + (summary.cash ?? 0));
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );

    it.effect(
      'counts an account that has both lots and a ledger once, from its lots',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* Database.add(Finance.makePortfolio({ name: 'Savings', baseCurrency: 'USD' }));
          yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(portfolio),
            account,
            transactions: statement,
          });
          const [held] = yield* Ledger.accountsOf(portfolio);
          const [msft] = yield* Database.query(Filter.type(Finance.Instrument)).run;
          // The broker reports 25 shares; the ledger's 20 are among them, not beside them.
          yield* Database.add(
            Obj.make(Finance.Lot, {
              [Obj.Parent]: held,
              account: Ref.make(held),
              instrument: Ref.make(msft),
              symbol: 'MSFT',
              quantity: 25,
              value: 11_250,
              currency: 'USD',
            }),
          );
          yield* Database.flush();

          const summary = yield* Operation.invoke(FinanceOperation.GetPortfolioSummary, {
            portfolio: Ref.make(portfolio),
          });
          expect(summary.holdings).toEqual([expect.objectContaining({ symbol: 'MSFT', quantity: 25, value: 11_250 })]);
          expect(summary.invested).toBe(11_250);
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );

    it.effect(
      'reads the history of every account of a portfolio in one pass',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* Database.add(Finance.makePortfolio({ name: 'Savings', baseCurrency: 'USD' }));
          const perAccount = 72;
          for (let index = 0; index < 7; index++) {
            const held = yield* Database.add(
              Finance.makeAccount({ [Obj.Parent]: portfolio, name: `Account ${index}`, institution: 'Example Bank' }),
            );
            yield* Ledger.appendTransactions(
              held,
              Array.from({ length: perAccount }, (_, row) =>
                Finance.makeTransaction({
                  key: { source: 'test', id: `${index}-${row}` },
                  account: Ref.make(held),
                  kind: 'deposit',
                  date: `2026-${String((row % 12) + 1).padStart(2, '0')}-01`,
                  amount: 10,
                  currency: 'USD',
                }),
              ),
            );
          }
          yield* Database.flush();

          const history = yield* Ledger.historyOf(portfolio);
          expect(history.accounts).toHaveLength(7);
          expect(history.transactions).toHaveLength(7 * perAccount);

          const summary = yield* Operation.invoke(FinanceOperation.GetPortfolioSummary, {
            portfolio: Ref.make(portfolio),
          });
          expect(summary.total).toBe(7 * perAccount * 10);
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );
  });

  describe('MoveAccount', () => {
    it.effect(
      'carries an account, its lots and its history into the target portfolio and out of the source',
      Effect.fnUntraced(
        function* ({ expect }) {
          const source = yield* Database.add(
            Finance.makePortfolio({ name: 'Interactive Brokers', baseCurrency: 'EUR' }),
          );
          const target = yield* Database.add(Finance.makePortfolio({ name: 'Savings', baseCurrency: 'USD' }));
          yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(source),
            account,
            transactions: statement,
          });
          const [moving] = yield* Ledger.accountsOf(source);
          yield* Ledger.appendValuations(moving, [
            Obj.make(Finance.Valuation, {
              [Obj.Meta]: { keys: [{ source: 'test', id: 'nav' }] },
              account: Ref.make(moving),
              date: '2026-12-01',
              currency: 'USD',
              total: 12_000,
            }),
          ]);
          const [msft] = yield* Database.query(Filter.type(Finance.Instrument)).run;
          const lot = yield* Database.add(
            Obj.make(Finance.Lot, {
              [Obj.Parent]: moving,
              account: Ref.make(moving),
              instrument: Ref.make(msft),
              symbol: 'MSFT',
              quantity: 20,
              value: 9_500,
              currency: 'USD',
              fxRate: 0.9,
            }),
          );
          yield* Database.flush();

          const before = yield* Operation.invoke(FinanceOperation.GetPortfolioSummary, { portfolio: Ref.make(source) });
          expect(before.transactions).toBe(5);
          expect(before.holdings).toEqual([expect.objectContaining({ symbol: 'MSFT', quantity: 20 })]);

          const moved = yield* Operation.invoke(FinanceOperation.MoveAccount, {
            account: Ref.make(moving),
            portfolio: Ref.make(target),
          });
          expect(moved).toMatchObject({ moved: true, lots: 1, transactions: 5, valuations: 1 });
          expect(moved.from?.target?.id).toBe(source.id);
          expect(Obj.getParent(moving)?.id).toBe(target.id);
          // The rate converted to the source's base currency, which the target does not share.
          expect(lot.fxRate).toBeUndefined();

          const into = yield* Operation.invoke(FinanceOperation.GetPortfolioSummary, { portfolio: Ref.make(target) });
          expect(into).toMatchObject({ total: 12_000, transactions: 5, valuedAt: '2026-12-01' });
          expect(into.holdings).toEqual([expect.objectContaining({ symbol: 'MSFT', quantity: 20, value: 9_500 })]);
          const outOf = yield* Operation.invoke(FinanceOperation.GetPortfolioSummary, { portfolio: Ref.make(source) });
          expect(outOf).toMatchObject({ total: 0, transactions: 0, holdings: [] });

          // A re-import into the target finds the account and the rows it brought with it.
          const again = yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(target),
            account,
            transactions: statement,
          });
          expect(again).toMatchObject({ added: 0, skipped: 5, accountCreated: false });

          const twice = yield* Operation.invoke(FinanceOperation.MoveAccount, {
            account: Ref.make(moving),
            portfolio: Ref.make(target),
          });
          expect(twice).toMatchObject({ moved: false, transactions: 5 });
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );
  });

  describe('MergePortfolio', () => {
    it.effect(
      "moves every account, the connector's binding and its reports, and deletes the emptied portfolio",
      Effect.fnUntraced(
        function* ({ expect }) {
          const source = yield* Database.add(
            Finance.makePortfolio({ name: 'Interactive Brokers', baseCurrency: 'USD', connector: 'ibkr' }),
          );
          const target = yield* Database.add(Finance.makePortfolio({ name: 'Savings', baseCurrency: 'USD' }));
          const collection = yield* Database.add(
            Collection.make({ name: 'Portfolios', objects: [Ref.make(source), Ref.make(target)] }),
          );
          yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(source),
            account,
            transactions: statement,
          });
          const [moving] = yield* Ledger.accountsOf(source);
          const [msft] = yield* Database.query(Filter.type(Finance.Instrument)).run;
          // Written before accounts owned lots: parented to the portfolio and naming it in the legacy field.
          const legacy = yield* Database.add(
            Obj.make(Finance.Lot, {
              [Obj.Parent]: moving,
              account: Ref.make(moving),
              portfolio: Ref.make(source),
              instrument: Ref.make(msft),
              symbol: 'MSFT',
              quantity: 20,
              value: 9_500,
              currency: 'USD',
            }),
          );
          const reports = yield* Ledger.reportFeed(source);
          yield* Database.flush();

          const merged = yield* Operation.invoke(FinanceOperation.MergePortfolio, {
            source: Ref.make(source),
            target: Ref.make(target),
          });
          expect(merged).toEqual({ merged: true, accounts: 1, lots: 1, connector: 'ibkr' });
          expect(target.connector).toBe('ibkr');
          expect(target.feed?.target?.id).toBe(reports.id);
          expect(Obj.getParent(reports)?.id).toBe(target.id);
          expect(Obj.getParent(moving)?.id).toBe(target.id);
          expect(legacy.portfolio?.target?.id).toBe(target.id);
          expect(collection.objects.map((ref) => Ledger.targetId(ref))).toEqual([target.id]);
          expect((yield* Database.query(Filter.type(Finance.Portfolio)).run).map((found) => found.id)).toEqual([
            target.id,
          ]);

          const summary = yield* Operation.invoke(FinanceOperation.GetPortfolioSummary, {
            portfolio: Ref.make(target),
          });
          expect(summary.transactions).toBe(5);
          expect(summary.holdings).toEqual([expect.objectContaining({ symbol: 'MSFT', quantity: 20, value: 9_500 })]);
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );

    it.effect(
      'leaves two portfolios with different connectors as they are',
      Effect.fnUntraced(
        function* ({ expect }) {
          const source = yield* Database.add(Finance.makePortfolio({ name: 'A', connector: 'ibkr' }));
          const target = yield* Database.add(Finance.makePortfolio({ name: 'B', connector: 'other' }));
          yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(source),
            account,
            transactions: statement,
          });
          const merged = yield* Operation.invoke(FinanceOperation.MergePortfolio, {
            source: Ref.make(source),
            target: Ref.make(target),
          });
          expect(merged).toEqual({ merged: false, conflict: 'connector', accounts: 0, lots: 0 });
          expect(yield* Ledger.accountsOf(source)).toHaveLength(1);
          expect(yield* Database.query(Filter.type(Finance.Portfolio)).run).toHaveLength(2);
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );
  });

  describe('instrument identity', () => {
    it.effect(
      'finds an instrument keyed by ticker when the same security arrives under a broker id',
      Effect.fnUntraced(
        function* ({ expect }) {
          const byTicker = yield* Operation.invoke(FinanceOperation.MaterializeInstrument, {
            key: { source: Finance.tickerSource('XETRA'), id: 'ASML' },
            symbol: 'ASML',
            exchange: 'XETRA',
          });
          const byBroker = yield* Operation.invoke(FinanceOperation.MaterializeInstrument, {
            key: { source: 'ibkr.com', id: '117589399' },
            symbol: 'ASML',
            currency: 'EUR',
            extraKeys: [{ source: Finance.ISIN_SOURCE, id: 'NL0010273215' }],
          });
          expect(byBroker.created).toBe(false);
          expect(byBroker.instrument.target?.id).toBe(byTicker.instrument.target?.id);
          const [instrument] = yield* Database.query(Filter.type(Finance.Instrument)).run;
          expect(instrument.currency).toBe('EUR');
          expect(Ledger.keysOf(instrument)).toContain('isin|NL0010273215');

          // Another listing of the same symbol states a different exchange, so it is its own instrument.
          const elsewhere = yield* Operation.invoke(FinanceOperation.MaterializeInstrument, {
            key: { source: Finance.tickerSource('NASDAQ'), id: 'ASML' },
            symbol: 'ASML',
            exchange: 'NASDAQ',
          });
          expect(elsewhere.created).toBe(true);
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );

    it.effect(
      'folds a duplicate instrument into the one kept, with the lots and transactions that named it',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* Database.add(Finance.makePortfolio({ name: 'Savings', baseCurrency: 'USD' }));
          yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(portfolio),
            account,
            transactions: statement,
          });
          const [duplicate] = yield* Database.query(Filter.type(Finance.Instrument)).run;
          const keep = yield* Database.add(
            Finance.makeInstrument({
              keys: [{ source: Finance.ISIN_SOURCE, id: 'US5949181045' }],
              name: 'Microsoft',
              symbol: 'MSFT',
              currency: 'USD',
            }),
          );
          const [held] = yield* Ledger.accountsOf(portfolio);
          const lot = yield* Database.add(
            Obj.make(Finance.Lot, {
              [Obj.Parent]: held,
              account: Ref.make(held),
              instrument: Ref.make(duplicate),
              symbol: 'MSFT',
              quantity: 20,
            }),
          );
          yield* Database.flush();

          const merged = yield* Operation.invoke(FinanceOperation.MergeInstruments, {
            keep: Ref.make(keep),
            duplicate: Ref.make(duplicate),
          });
          // Two buys and a dividend name the instrument.
          expect(merged).toEqual({ merged: true, lots: 1, transactions: 3 });
          expect(lot.instrument.target?.id).toBe(keep.id);
          expect(keep.exchange).toBe('NASDAQ');
          expect(Ledger.keysOf(keep)).toEqual(expect.arrayContaining(['isin|US5949181045', 'ticker/NASDAQ|MSFT']));
          expect((yield* Database.query(Filter.type(Finance.Instrument)).run).map((found) => found.id)).toEqual([
            keep.id,
          ]);
          const rows = yield* Ledger.items(held, Finance.Transaction);
          expect(rows.flatMap((row) => (row.instrument ? [Ledger.targetId(row.instrument)] : []))).toEqual([
            keep.id,
            keep.id,
            keep.id,
          ]);
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );
  });

  describe('migration from a portfolio feed', () => {
    /** A portfolio as stored before accounts owned feeds: history in its own feed, lots as its children. */
    const legacyPortfolio = Effect.fnUntraced(function* () {
      const portfolio = yield* Database.add(
        Obj.make(Finance.Portfolio, {
          name: 'Savings',
          baseCurrency: 'USD',
          feed: Ref.make(Finance.makeReportFeed('Savings')),
        }),
      );
      const feed = yield* Database.load(portfolio.feed ?? Ref.make(Finance.makeReportFeed()));
      const held = yield* Database.add(
        Obj.make(Finance.Account, { [Obj.Parent]: portfolio, name: 'Brokerage', institution: 'Example Securities' }),
      );
      const deleted = yield* Database.add(
        Obj.make(Finance.Account, { [Obj.Parent]: portfolio, name: 'Fork', institution: 'Elsewhere' }),
      );
      const msft = yield* Database.add(Finance.makeInstrument({ name: 'Microsoft', symbol: 'MSFT' }));
      const row = (id: string | undefined, fields: Partial<Obj.MakeProps<typeof Finance.Transaction>>) =>
        Finance.makeTransaction({
          ...(id ? { key: { source: 'test', id } } : {}),
          kind: 'deposit',
          date: '2026-10-01',
          amount: 1_000,
          currency: 'USD',
          ...fields,
        });
      yield* Feed.append(feed, [
        row('1', { account: Ref.make(held) }),
        row('2', { account: Ref.make(held), kind: 'buy', amount: -450, symbol: 'MSFT', quantity: 1, price: 450 }),
        // No foreign key and no account.
        row(undefined, { amount: 70 }),
        row('4', { account: Ref.make(deleted), amount: 50_000 }),
        Obj.make(Finance.Valuation, { account: Ref.make(held), date: '2026-12-01', currency: 'USD', total: 2_000 }),
        Obj.make(Finance.Valuation, { account: Ref.make(deleted), date: '2026-12-01', currency: 'USD', total: 50_000 }),
      ]);
      const lot = yield* Database.add(
        Obj.make(Finance.Lot, {
          [Obj.Parent]: portfolio,
          portfolio: Ref.make(portfolio),
          account: Ref.make(held),
          instrument: Ref.make(msft),
          symbol: 'MSFT',
          quantity: 1,
          value: 500,
          currency: 'USD',
        }),
      );
      yield* Database.remove(deleted);
      yield* Database.flush();
      return { portfolio, feed, held, lot };
    });

    it.effect(
      'moves each row into the feed of its account once, and leaves rows of deleted accounts as reported orphans',
      Effect.fnUntraced(
        function* ({ expect }) {
          const { portfolio, feed, held, lot } = yield* legacyPortfolio();

          const first = yield* Ledger.migratePortfolio(portfolio);
          expect(first).toEqual({ transactions: 3, valuations: 1, lots: 1, orphaned: 2 });
          expect(yield* Ledger.migratePortfolio(portfolio)).toEqual({
            transactions: 0,
            valuations: 0,
            lots: 0,
            orphaned: 2,
          });

          const moved = yield* Ledger.items(held, Finance.Transaction);
          expect(moved.map((transaction) => Obj.getMeta(transaction).keys[0].id).sort()).toEqual(['1', '2']);
          expect(yield* Ledger.items(held, Finance.Valuation)).toHaveLength(1);
          expect(Obj.getParent(lot)?.id).toBe(held.id);

          // The row that named no account has one now.
          const accounts = yield* Ledger.accountsOf(portfolio);
          const unassigned = accounts.find((entry) => entry.name === 'Unassigned');
          expect(unassigned).toBeDefined();
          const loose = unassigned ? yield* Ledger.items(unassigned, Finance.Transaction) : [];
          expect(loose.map((transaction) => transaction.amount)).toEqual([70]);
          expect(loose[0].account?.target?.id).toBe(unassigned?.id);
          expect(Obj.getMeta(loose[0]).keys[0].source).toBe(Ledger.MIGRATED_SOURCE);

          // Only the orphans are left behind, and they count nowhere.
          expect(yield* Ledger.items(feed, Finance.Transaction)).toHaveLength(1);
          const summary = yield* Operation.invoke(FinanceOperation.GetPortfolioSummary, {
            portfolio: Ref.make(portfolio),
          });
          expect(summary).toMatchObject({ transactions: 3, orphanedTransactions: 1, orphanedValuations: 1 });
          expect(summary.total).toBe(2_000);

          const removed = yield* Operation.invoke(FinanceOperation.RemoveOrphanedRows, {
            portfolio: Ref.make(portfolio),
          });
          expect(removed).toEqual({ transactions: 1, valuations: 1 });
          expect(yield* Ledger.items(feed, Finance.Transaction)).toHaveLength(0);
          const after = yield* Operation.invoke(FinanceOperation.GetPortfolioSummary, {
            portfolio: Ref.make(portfolio),
          });
          expect(after.orphanedTransactions).toBeUndefined();
          expect(after).toMatchObject({ transactions: 3, total: 2_000 });
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );

    it.effect(
      'finishes a migration that stopped after copying, without duplicating a row',
      Effect.fnUntraced(
        function* ({ expect }) {
          const { portfolio, feed, held } = yield* legacyPortfolio();
          // As an interrupted run leaves it: a row already in the account feed and still in the portfolio feed.
          yield* Ledger.appendTransactions(held, [
            Finance.makeTransaction({
              key: { source: 'test', id: '1' },
              kind: 'deposit',
              date: '2026-10-01',
              amount: 1_000,
              currency: 'USD',
              account: Ref.make(held),
            }),
          ]);
          yield* Ledger.migratePortfolio(portfolio);
          expect(yield* Ledger.items(held, Finance.Transaction)).toHaveLength(2);
          expect(yield* Ledger.items(feed, Finance.Transaction)).toHaveLength(1);
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );

    it.effect(
      'a write to a stored portfolio migrates it first, so a re-import still finds its rows',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* Database.add(
            Obj.make(Finance.Portfolio, { name: 'Savings', feed: Ref.make(Finance.makeReportFeed('Savings')) }),
          );
          const feed = yield* Database.load(portfolio.feed ?? Ref.make(Finance.makeReportFeed()));
          const held = yield* Database.add(Obj.make(Finance.Account, { [Obj.Parent]: portfolio, ...account }));
          // Keyed as AddTransactions keyed them when it wrote to the portfolio feed.
          yield* Feed.append(feed, [
            Finance.makeTransaction({
              key: { source: 'org.dxos.plugin.finance.import', id: `${held.id}|T-1` },
              kind: 'buy',
              date: '2026-10-02',
              amount: -4_501,
              currency: 'USD',
              account: Ref.make(held),
            }),
          ]);
          const result = yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(portfolio),
            account,
            transactions: statement,
          });
          expect(result).toMatchObject({ added: 4, skipped: 1, accountCreated: false });
          expect(yield* Ledger.items(portfolio, Finance.Transaction)).toHaveLength(5);
          expect(yield* Ledger.items(feed, Finance.Transaction)).toHaveLength(0);
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );
  });
});
