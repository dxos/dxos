//
// Copyright 2026 DXOS.org
//

import { afterEach, beforeEach, describe, it } from '@effect/vitest';
import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import { Database, Feed, Filter, Obj, Query, Ref } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as FinanceOperation from '@dxos/plugin-finance/FinanceOperation';
import * as Ledger from '@dxos/plugin-finance/Ledger';

import { IbkrOperationHandlerSet } from '#operations';
import { Ibkr, IbkrOperation } from '#types';

import { IBKR_CONNECTOR_ID, IBKR_SOURCE } from '../constants.ts';
import { isoDate, lotKey, tradeAmount } from './materialize.ts';

const xml = readFileSync(fileURLToPath(new URL('../services/__fixtures__/flex-report.xml', import.meta.url)), 'utf8');
const credentials = [{ service: IBKR_SOURCE, apiKey: 'test-token', account: 'TEST-QID' }];
const SYNC_TIMEOUT = 20 * 1_000;
const types = [
  Feed.Feed,
  Ibkr.Report,
  Finance.Portfolio,
  Finance.Account,
  Finance.Instrument,
  Finance.Lot,
  Finance.Transaction,
  Finance.Valuation,
];
const originalFetch = globalThis.fetch;

/** The finance plugin's handler finds an instrument by any of its keys; this stand-in does the same. */
const materializeInstrument = FinanceOperation.MaterializeInstrument.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ key, extraKeys = [], ...fields }) {
      const keys = [key, ...extraKeys];
      const [existing] = yield* Database.query(Query.select(Filter.foreignKeys(Finance.Instrument, keys))).run;
      if (existing) {
        return { instrument: Ref.make(existing), created: false };
      }
      const instrument = yield* Database.add(
        Finance.makeInstrument({ keys, ...fields, name: fields.name ?? fields.symbol }),
      );
      return { instrument: Ref.make(instrument), created: true };
    }),
  ),
);

const testLayer = (layerCredentials: typeof credentials) =>
  AssistantTestLayer({
    operationHandlers: [IbkrOperationHandlerSet, OperationHandlerSet.make(materializeInstrument)],
    types,
    credentials: layerCredentials,
    disableLlmMemoization: true,
  });

/** Without the Flex credential, for the operations that never reach the Flex Web Service. */
const TestLayer = testLayer([]);

/** With the Flex credential, for SyncPortfolioReport. */
const SyncTestLayer = testLayer(credentials);

describe('IBKR operations', () => {
  beforeEach(() => {
    globalThis.fetch = flexFetch(xml);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  describe('SyncPortfolioReport', () => {
    it.effect(
      'stores the report in the portfolio feed for the read operations',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* addPortfolio();

          const sync = yield* Operation.invoke(IbkrOperation.SyncPortfolioReport, { portfolio: Ref.make(portfolio) });
          expect(sync).toMatchObject({ positions: 4, trades: 2, cash: 3 });
          expect(typeof sync.fetchedAt).toBe('string');

          // Omitting the portfolio reads the space's IBKR portfolio.
          const read = yield* Operation.invoke(IbkrOperation.GetPortfolio, {});
          expect(read.positions).toHaveLength(4);
          expect(read.cash.map((entry) => entry.currency)).toEqual(['USD', 'EUR', 'USD']);
          expect(read.fetchedAt).toBe(sync.fetchedAt);

          // Fixture trade dates are old; the 7-day filter returns none.
          const trades = yield* Operation.invoke(IbkrOperation.GetTrades, { portfolio: Ref.make(portfolio) });
          expect(trades.trades).toHaveLength(0);
        },
        Effect.provide(SyncTestLayer),
        TestHelpers.provideTestContext,
      ),
      SYNC_TIMEOUT,
    );

    it.effect(
      'fails clearly when the credential is missing',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* addPortfolio();
          const exit = yield* Operation.invoke(IbkrOperation.SyncPortfolioReport, {
            portfolio: Ref.make(portfolio),
          }).pipe(Effect.exit);
          expect(failureOf(exit)).toMatch(/Credential not found|missing the Flex/);
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );

    it.effect(
      'records each transaction and valuation once across overlapping reports',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* addPortfolio();
          yield* Operation.invoke(IbkrOperation.SyncPortfolioReport, { portfolio: Ref.make(portfolio) });

          // The next report repeats the old rows and adds one dividend.
          const overlapping = xml.replace(
            '</CashTransactions>',
            '<CashTransaction currency="USD" type="Dividends" symbol="ACME" conid="1000001" dateTime="20251215" amount="13" transactionID="6007" />\n</CashTransactions>',
          );
          globalThis.fetch = flexFetch(overlapping);
          const second = yield* Operation.invoke(IbkrOperation.SyncPortfolioReport, { portfolio: Ref.make(portfolio) });
          expect(second.materialized).toMatchObject({ transactions: 1, valuations: 0, removedLots: 0 });

          expect(yield* Ledger.items(portfolio, Finance.Transaction)).toHaveLength(9);
          expect(yield* Ledger.items(portfolio, Finance.Valuation)).toHaveLength(3);
          expect(yield* Database.query(Filter.type(Finance.Account)).run).toHaveLength(2);
          expect(yield* Database.query(Filter.type(Finance.Instrument)).run).toHaveLength(4);
          expect(yield* Ledger.lotsOf(portfolio)).toHaveLength(6);
        },
        Effect.provide(SyncTestLayer),
        TestHelpers.provideTestContext,
      ),
      SYNC_TIMEOUT,
    );
    it.effect(
      'keeps syncing an account that was moved to another portfolio, without making a second one',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* addPortfolio();
          yield* Operation.invoke(IbkrOperation.SyncPortfolioReport, { portfolio: Ref.make(portfolio) });
          const savings = yield* Database.add(Finance.makePortfolio({ name: 'Savings', baseCurrency: 'USD' }));
          for (const account of yield* Ledger.accountsOf(portfolio)) {
            yield* Ledger.moveAccount(account, savings);
          }
          expect(yield* Ledger.items(savings, Finance.Transaction)).toHaveLength(8);
          expect(yield* Ledger.lotsOf(savings)).toHaveLength(6);
          expect(yield* Ledger.items(portfolio, Finance.Transaction)).toHaveLength(0);

          const overlapping = xml.replace(
            '</CashTransactions>',
            '<CashTransaction currency="USD" type="Dividends" symbol="ACME" conid="1000001" dateTime="20251215" amount="13" transactionID="6007" />\n</CashTransactions>',
          );
          globalThis.fetch = flexFetch(overlapping);
          const second = yield* Operation.invoke(IbkrOperation.SyncPortfolioReport, { portfolio: Ref.make(portfolio) });
          expect(second.materialized).toMatchObject({ accounts: 2, transactions: 1, valuations: 0, removedLots: 0 });

          // The same two accounts, still in the portfolio they were moved to, carry the new row and the lots.
          expect(yield* Database.query(Filter.type(Finance.Account)).run).toHaveLength(2);
          expect(yield* Ledger.accountsOf(portfolio)).toHaveLength(0);
          expect(yield* Ledger.items(savings, Finance.Transaction)).toHaveLength(9);
          expect(yield* Ledger.lotsOf(savings)).toHaveLength(6);
          expect(yield* Ledger.lotsOf(portfolio)).toHaveLength(0);
          // The connector portfolio stays as the sync source, holding only the raw reports.
          expect(yield* Ledger.items(yield* Ledger.reportFeed(portfolio), Ibkr.Report)).toHaveLength(2);
        },
        Effect.provide(SyncTestLayer),
        TestHelpers.provideTestContext,
      ),
      SYNC_TIMEOUT,
    );
  });

  describe('GetTrades', () => {
    it.effect(
      'filters to only trades within the last 7 days',
      Effect.fnUntraced(
        function* ({ expect }) {
          const yesterday = new Date();
          yesterday.setDate(yesterday.getDate() - 1);
          const ymd = yesterday.toISOString().slice(0, 10).replace(/-/g, '');
          const recentXml = `<FlexQueryResponse><FlexStatements count="1"><FlexStatement accountId="U1">
      <Trades>
        <Trade currency="USD" symbol="WIDG" tradeDate="${ymd}" buySell="BUY" quantity="10" tradePrice="200" ibCommission="-1" />
      </Trades>
    </FlexStatement></FlexStatements></FlexQueryResponse>`;
          const portfolio = yield* addPortfolio();
          globalThis.fetch = flexFetch(recentXml);

          yield* Operation.invoke(IbkrOperation.SyncPortfolioReport, { portfolio: Ref.make(portfolio) });
          const trades = yield* Operation.invoke(IbkrOperation.GetTrades, { portfolio: Ref.make(portfolio) });
          expect(trades.trades).toHaveLength(1);
          expect(trades.trades[0]).toMatchObject({ symbol: 'WIDG', side: 'buy', accountId: 'U1' });
        },
        Effect.provide(SyncTestLayer),
        TestHelpers.provideTestContext,
      ),
      SYNC_TIMEOUT,
    );
  });

  describe('GetPortfolio', () => {
    it.effect(
      'returns empty before any sync has run',
      Effect.fnUntraced(
        function* ({ expect }) {
          yield* addPortfolio();
          const portfolio = yield* Operation.invoke(IbkrOperation.GetPortfolio, {});
          expect(portfolio.positions).toHaveLength(0);
          expect(portfolio.cash).toHaveLength(0);
          expect(portfolio.fetchedAt).toBeUndefined();
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );
  });

  describe('ImportPortfolioReport', () => {
    it.effect(
      "keeps each portfolio's reports in its own feed",
      Effect.fnUntraced(
        function* ({ expect }) {
          const first = yield* addPortfolio();
          const second = yield* addPortfolio();

          yield* Operation.invoke(IbkrOperation.ImportPortfolioReport, { portfolio: Ref.make(first), xml });

          const reportsOf = Effect.fnUntraced(function* (portfolio: Finance.Portfolio) {
            return yield* Ledger.items(yield* Ledger.reportFeed(portfolio), Ibkr.Report);
          });
          expect(yield* reportsOf(first)).toHaveLength(1);
          expect(yield* reportsOf(second)).toHaveLength(0);
          const read = yield* Operation.invoke(IbkrOperation.GetPortfolio, { portfolio: Ref.make(second) });
          expect(read.positions).toHaveLength(0);
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );

    it.effect(
      'rejects a file that is not a Flex report',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* addPortfolio();
          const exit = yield* Operation.invoke(IbkrOperation.ImportPortfolioReport, {
            portfolio: Ref.make(portfolio),
            xml: '<html>not a report</html>',
          }).pipe(Effect.exit);
          expect(failureOf(exit)).toMatch(/not a valid Interactive Brokers Flex report/);
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );

    it.effect(
      'records a position transferred in as a zero-cash deposit of its shares',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* addPortfolio();
          const withTransfer = xml.replace(
            '<CashReport>',
            '<Transfers>\n<Transfer accountId="U0000001" currency="EUR" fxRateToBase="1.1" assetCategory="STK" subCategory="ETF" symbol="GLBX" conid="1000002" isin="IE0000000022" listingExchange="IBIS" date="20251120" type="FOP" direction="IN" quantity="8" transferPrice="45" transactionID="8001" />\n</Transfers>\n<CashReport>',
          );
          const first = yield* Operation.invoke(IbkrOperation.ImportPortfolioReport, {
            portfolio: Ref.make(portfolio),
            xml: withTransfer,
          });
          expect(first.materialized.transactions).toBe(9);
          const transactions = yield* Ledger.items(portfolio, Finance.Transaction);
          const transfer = transactions.find((transaction) => transaction.description === 'FOP');
          expect(transfer).toMatchObject({
            kind: 'deposit',
            date: '2025-11-20',
            amount: 0,
            currency: 'EUR',
            symbol: 'GLBX',
            quantity: 8,
            price: 45,
          });
          expect(transfer && Obj.getMeta(transfer).keys).toContainEqual({ source: IBKR_SOURCE, id: 'transfer/8001' });
          // The transfer's instrument is the one the open position already names.
          const lots = yield* Ledger.lotsOf(portfolio);
          const glbx = lots.find((lot) => lot.symbol === 'GLBX');
          expect(transfer?.instrument && glbx && Ledger.targetId(transfer.instrument)).toBe(
            glbx && Ledger.targetId(glbx.instrument),
          );

          const again = yield* Operation.invoke(IbkrOperation.ImportPortfolioReport, {
            portfolio: Ref.make(portfolio),
            xml: withTransfer,
          });
          expect(again.materialized.transactions).toBe(0);
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );

    it.effect(
      'materializes accounts, instruments, lots, transactions and valuations',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* addPortfolio();

          const { materialized } = yield* Operation.invoke(IbkrOperation.ImportPortfolioReport, {
            portfolio: Ref.make(portfolio),
            xml,
          });
          expect(materialized).toEqual({ accounts: 2, lots: 6, removedLots: 0, transactions: 8, valuations: 3 });
          expect(portfolio.baseCurrency).toBe('USD');

          // Two Flex accounts become two accounts, children of the portfolio.
          const accounts = yield* Database.query(Filter.type(Finance.Account)).run;
          expect(accounts.map((account) => account.number).sort()).toEqual(['U0000001', 'U0000002']);
          expect(accounts.every((account) => Obj.getParent(account)?.id === portfolio.id)).toBe(true);
          expect(accounts[0]).toMatchObject({ institution: 'Interactive Brokers', kind: 'brokerage', currency: 'USD' });

          // Each account holds its own ACME lot; the two lots share one instrument.
          const lots = yield* Ledger.lotsOf(portfolio);
          const acmeLots = lots.filter((lot) => lot.symbol === 'ACME' && !lot.sold);
          const accountOf = (lot: Finance.Lot) =>
            accounts.find((account) => account.id === lot.account?.target?.id)?.number;
          expect(acmeLots.map(accountOf).sort()).toEqual(['U0000001', 'U0000001', 'U0000002']);
          expect(new Set(acmeLots.map((lot) => lot.instrument.target?.id)).size).toBe(1);
          expect(acmeLots.filter((lot) => accountOf(lot) === 'U0000002').map((lot) => Obj.getMeta(lot).keys)).toEqual([
            [{ source: IBKR_SOURCE, id: 'open/U0000002/1000001/5101' }],
          ]);
          const closed = lots.find((lot) => lot.sold);
          expect(closed).toMatchObject({ symbol: 'WIDG', quantity: 4, acquired: '2024-03-01', sold: '2026-05-21' });

          // The NYSE listing keys its instrument by conid, ISIN and its exchange-qualified ticker; no NASDAQ default.
          const instruments = yield* Database.query(Filter.type(Finance.Instrument)).run;
          const bolt = instruments.find((instrument) => instrument.symbol === 'BOLT');
          expect(bolt).toMatchObject({
            exchange: 'NYSE',
            assetClass: 'stock',
            currency: 'USD',
            name: 'BOLTWORKS INDUSTRIES',
          });
          expect(bolt && Obj.getMeta(bolt).keys).toEqual(
            expect.arrayContaining([
              { source: Finance.IBKR_CONID_SOURCE, id: '1000003' },
              { source: Finance.ISIN_SOURCE, id: 'US0000000039' },
              { source: Finance.tickerSource('NYSE'), id: 'BOLT' },
            ]),
          );
          expect(instruments.find((instrument) => instrument.symbol === 'GLBX')?.assetClass).toBe('etf');

          // Trades and cash transactions land in their account's feed, signed by their cash effect.
          const transactions = yield* Ledger.items(portfolio, Finance.Transaction);
          const first = accounts.find((account) => account.number === 'U0000001');
          expect(first && (yield* Ledger.items(first, Finance.Transaction)).length).toBeGreaterThan(0);
          expect(transactions.every((transaction) => transaction.account !== undefined)).toBe(true);
          const byId = (id: string) => transactions.find((transaction) => Obj.getMeta(transaction).keys[0]?.id === id);
          expect(byId('5001')).toMatchObject({
            kind: 'buy',
            date: '2024-01-15',
            amount: -1501,
            quantity: 10,
            price: 150,
          });
          expect(byId('5010')).toMatchObject({ kind: 'sell', amount: 799, quantity: 4 });
          expect(byId('6001')).toMatchObject({ kind: 'dividend', amount: 12.5, symbol: 'ACME', date: '2025-03-15' });
          expect(byId('6101')).toMatchObject({ kind: 'withdrawal', amount: -200 });

          // One valuation per account per day: the equity summary's two days, and the fallback for the second account.
          const valuations = yield* Ledger.items(portfolio, Finance.Valuation);
          expect(
            valuations.map((valuation) => [accountOfRef(accounts, valuation.account), valuation.date, valuation.total]),
          ).toEqual(
            expect.arrayContaining([
              ['U0000001', '2025-12-30', 9390],
              ['U0000001', '2025-12-31', 9542.47],
              ['U0000002', '2025-12-31', 1100],
            ]),
          );
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );

    it.effect(
      "updates a partially sold lot in place and removes a closed position's lot",
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* addPortfolio();
          yield* Operation.invoke(IbkrOperation.ImportPortfolioReport, { portfolio: Ref.make(portfolio), xml });
          const findLot = Effect.fnUntraced(function* (key: string) {
            const lots = yield* Ledger.lotsOf(portfolio);
            return lots.find((lot) => Obj.getMeta(lot).keys.some((entry) => entry.id === key));
          });
          const before = yield* findLot('open/U0000001/1000001/5001');
          expect(before?.quantity).toBe(10);

          // 4 of the first ACME lot are sold; BOLT is sold entirely.
          const later = xml
            .replace(
              'position="10" markPrice="200" positionValue="2000"',
              'position="6" markPrice="200" positionValue="1200"',
            )
            .replace(/<OpenPosition [^>]*symbol="BOLT"[^>]*\/>\n/g, '');
          const { materialized } = yield* Operation.invoke(IbkrOperation.ImportPortfolioReport, {
            portfolio: Ref.make(portfolio),
            xml: later,
          });
          expect(materialized.removedLots).toBe(1);

          const after = yield* findLot('open/U0000001/1000001/5001');
          expect(after?.id).toBe(before?.id);
          expect(after?.quantity).toBe(6);
          expect(yield* findLot('open/U0000001/1000003/5004')).toBeUndefined();
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );
  });

  describe('MaterializeReport', () => {
    it.effect(
      'rebuilds from a chosen stored report',
      Effect.fnUntraced(
        function* ({ expect }) {
          const portfolio = yield* addPortfolio();
          const report = Obj.make(Ibkr.Report, { xml, fetchedAt: '2026-01-01T06:00:00.000Z' });
          yield* Feed.append(yield* Ledger.reportFeed(portfolio), [report]);

          const result = yield* Operation.invoke(IbkrOperation.MaterializeReport, {
            portfolio: Ref.make(portfolio),
            report: Ref.make(report),
          });
          expect(result).toMatchObject({ accounts: 2, lots: 6 });
          const again = yield* Operation.invoke(IbkrOperation.MaterializeReport, { portfolio: Ref.make(portfolio) });
          expect(again).toMatchObject({ lots: 6, transactions: 0, valuations: 0 });
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );
  });
});

describe('materialize helpers', () => {
  it('lot keys leave quantity out and are scoped by account', ({ expect }) => {
    const lot = { symbol: 'ACME', quantity: 10, accountId: 'U1', conid: '42', originatingTransactionId: '7' };
    expect(lotKey(lot)).toBe('open/U1/42/7');
    expect(lotKey({ ...lot, quantity: 6 })).toBe(lotKey(lot));
    expect(lotKey({ ...lot, accountId: 'U2' })).not.toBe(lotKey(lot));
    expect(lotKey({ symbol: 'acme', quantity: 1, acquired: '20240101;120000' })).toBe('open//ACME/20240101;120000');
    expect(lotKey({ ...lot, sold: '20260101', transactionId: '9' })).toBe('closed/U1/42/9');
    expect(lotKey({ symbol: 'ACME', quantity: -1, acquired: '20240101', sold: '20260101' })).toBe(
      'closed//ACME/20240101+20260101',
    );
  });

  it('a trade amount is the negated notional plus the (negative) commission', ({ expect }) => {
    expect(tradeAmount({ date: '', side: 'buy', symbol: 'A', quantity: 10, price: 150, commission: -1 })).toBe(-1501);
    expect(tradeAmount({ date: '', side: 'sell', symbol: 'A', quantity: -4, price: 200, commission: -1 })).toBe(799);
  });

  it('isoDate converts IBKR dates', ({ expect }) => {
    expect(isoDate('20250315;202000')).toBe('2025-03-15');
    expect(isoDate('20250315')).toBe('2025-03-15');
    expect(isoDate('2025-03-15')).toBe('2025-03-15');
    expect(isoDate(undefined)).toBeUndefined();
  });
});

const addPortfolio = () =>
  Database.add(Finance.makePortfolio({ name: 'Interactive Brokers', connector: IBKR_CONNECTOR_ID }));

const accountOfRef = (accounts: Finance.Account[], ref: Ref.Ref<Finance.Account> | undefined) =>
  accounts.find((account) => account.id === ref?.target?.id)?.number;

/** The rendered cause of a failed exit, so a test can match its message whether it failed or died. */
const failureOf = <A, E>(exit: Exit.Exit<A, E>): string => (Exit.isFailure(exit) ? Cause.pretty(exit.cause) : '');

/** Answers the Flex SendRequest, then serves `body` as the statement. */
const flexFetch =
  (body: string): typeof fetch =>
  async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    return new Response(
      url.includes('SendRequest')
        ? '<FlexStatementResponse><Status>Success</Status><ReferenceCode>REF</ReferenceCode></FlexStatementResponse>'
        : body,
    );
  };
