//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import { readFileSync } from 'node:fs';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import * as Operation from '@dxos/compute/Operation';
import { Database, Feed, Filter, Obj, Query, Ref } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';

import { FinanceOperationHandlerSet } from '#operations';
import { Finance, FinanceOperation } from '#types';

import * as Ledger from '../ledger/Ledger.ts';

const TestLayer = AssistantTestLayer({
  operationHandlers: FinanceOperationHandlerSet,
  types: [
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

          const feed = yield* Database.load(portfolio.feed);
          const stored = yield* Ledger.items(feed, Finance.Transaction);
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

          const feed = yield* Database.load(portfolio.feed);
          const stored = yield* Ledger.items(feed, Finance.Transaction);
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
            { symbol: 'MSFT', quantity: 15, value: 6_000, costBasis: 5_100, unrealizedPnl: 900, currency: 'USD' },
            { symbol: 'IWDA', quantity: 20, value: 1_000, currency: 'EUR' },
          ]);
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
  });

  describe('orphaned rows', () => {
    it.effect(
      'are left out of every count, reported, and removed only on request',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* Database.add(Finance.makePortfolio({ name: 'Savings', baseCurrency: 'USD' }));
          yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(portfolio),
            account,
            transactions: statement,
          });
          yield* Operation.invoke(FinanceOperation.AddTransactions, {
            portfolio: Ref.make(portfolio),
            account: { name: 'Fork', institution: 'Elsewhere', number: '999' },
            transactions: [{ kind: 'deposit', date: '2026-10-05', amount: 50_000, currency: 'USD' }],
          });
          const [forked] = (yield* Database.query(Filter.type(Finance.Account)).run).filter(
            (entry) => entry.name === 'Fork',
          );
          const feed = yield* Database.load(portfolio.feed);
          yield* Feed.append(feed, [
            Obj.make(Finance.Valuation, {
              account: Ref.make(forked),
              date: '2026-12-01',
              currency: 'USD',
              total: 50_000,
            }),
          ]);
          yield* Database.remove(forked);
          yield* Database.flush();

          const summary = yield* Operation.invoke(FinanceOperation.GetPortfolioSummary, {
            portfolio: Ref.make(portfolio),
          });
          expect(summary).toMatchObject({ transactions: 5, orphanedTransactions: 1, orphanedValuations: 1 });
          // The dead account's deposit and valuation are in no total.
          expect(summary.total).toBeCloseTo(10_009.6);
          expect(yield* Ledger.items(feed, Finance.Transaction)).toHaveLength(6);

          const removed = yield* Operation.invoke(FinanceOperation.RemoveOrphanedRows, {
            portfolio: Ref.make(portfolio),
          });
          expect(removed).toEqual({ transactions: 1, valuations: 1 });
          expect(yield* Ledger.items(feed, Finance.Transaction)).toHaveLength(5);
          expect(yield* Ledger.items(feed, Finance.Valuation)).toHaveLength(0);
          const after = yield* Operation.invoke(FinanceOperation.GetPortfolioSummary, {
            portfolio: Ref.make(portfolio),
          });
          expect(after.orphanedTransactions).toBeUndefined();
          expect(after.total).toBeCloseTo(10_009.6);
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );
  });
});
