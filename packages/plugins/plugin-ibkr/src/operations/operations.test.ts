//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { configuredCredentialsLayer } from '@dxos/compute-runtime';
import * as Operation from '@dxos/compute/Operation';
import { Database, Feed, Filter, Obj, Query, Ref } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as FinanceOperation from '@dxos/plugin-finance/FinanceOperation';
import * as Ledger from '@dxos/plugin-finance/Ledger';

import { Ibkr } from '#types';

import { IBKR_CONNECTOR_ID, IBKR_SOURCE } from '../constants.ts';
import GetPortfolioHandler from './get-portfolio.ts';
import GetTradesHandler from './get-trades.ts';
import ImportPortfolioReportHandler from './import-portfolio.ts';
import MaterializeReportHandler from './materialize-report.ts';
import { isoDate, lotKey, tradeAmount } from './materialize.ts';
import SyncPortfolioReportHandler from './sync-portfolio.ts';

const xml = readFileSync(fileURLToPath(new URL('../services/__fixtures__/flex-report.xml', import.meta.url)), 'utf8');
const credentials = [{ service: IBKR_SOURCE, apiKey: 'test-token', account: 'TEST-QID' }];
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

// TODO(dmaretskyi): convert this suite to the style that uses composer test harness.
describe('IBKR operations', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
    globalThis.fetch = flexFetch(xml);
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    await builder.close();
  });

  test('SyncPortfolioReport stores the report in the portfolio feed for the read operations', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types });
    const portfolio = addPortfolio(db);

    const sync = await run(SyncPortfolioReportHandler.handler({ portfolio: Ref.make(portfolio) }), db, credentials);
    expect(sync).toMatchObject({ positions: 4, trades: 2, cash: 3 });
    expect(typeof sync.fetchedAt).toBe('string');

    // Omitting the portfolio reads the space's IBKR portfolio.
    const read = await run(GetPortfolioHandler.handler({}), db);
    expect(read.positions).toHaveLength(4);
    expect(read.cash.map((entry) => entry.currency)).toEqual(['USD', 'EUR', 'USD']);
    expect(read.fetchedAt).toBe(sync.fetchedAt);

    // Fixture trade dates are old; the 7-day filter returns none.
    const trades = await run(GetTradesHandler.handler({ portfolio: Ref.make(portfolio) }), db);
    expect(trades.trades).toHaveLength(0);
  }, 20_000);

  test('two portfolios keep their reports in their own feeds', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types });
    const first = addPortfolio(db);
    const second = addPortfolio(db);

    await run(ImportPortfolioReportHandler.handler({ portfolio: Ref.make(first), xml }), db);

    const reportsOf = async (portfolio: Finance.Portfolio) =>
      db.query(Query.select(Filter.type(Ibkr.Report)).from(await portfolio.feed.load())).run();
    expect(await reportsOf(first)).toHaveLength(1);
    expect(await reportsOf(second)).toHaveLength(0);
    expect((await run(GetPortfolioHandler.handler({ portfolio: Ref.make(second) }), db)).positions).toHaveLength(0);
  });

  test('GetTrades filters to only trades within the last 7 days', async ({ expect }) => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const ymd = yesterday.toISOString().slice(0, 10).replace(/-/g, '');
    const recentXml = `<FlexQueryResponse><FlexStatements count="1"><FlexStatement accountId="U1">
      <Trades>
        <Trade currency="USD" symbol="WIDG" tradeDate="${ymd}" buySell="BUY" quantity="10" tradePrice="200" ibCommission="-1" />
      </Trades>
    </FlexStatement></FlexStatements></FlexQueryResponse>`;
    const { db } = await builder.createDatabase({ types });
    const portfolio = addPortfolio(db);
    globalThis.fetch = flexFetch(recentXml);

    await run(SyncPortfolioReportHandler.handler({ portfolio: Ref.make(portfolio) }), db, credentials);
    const trades = await run(GetTradesHandler.handler({ portfolio: Ref.make(portfolio) }), db);
    expect(trades.trades).toHaveLength(1);
    expect(trades.trades[0]).toMatchObject({ symbol: 'WIDG', side: 'buy', accountId: 'U1' });
  }, 20_000);

  test('GetPortfolio returns empty before any sync has run', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types });
    addPortfolio(db);
    const portfolio = await run(GetPortfolioHandler.handler({}), db);
    expect(portfolio.positions).toHaveLength(0);
    expect(portfolio.cash).toHaveLength(0);
    expect(portfolio.fetchedAt).toBeUndefined();
  });

  test('ImportPortfolioReport rejects a file that is not a Flex report', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types });
    const portfolio = addPortfolio(db);
    await expect(
      run(
        ImportPortfolioReportHandler.handler({ portfolio: Ref.make(portfolio), xml: '<html>not a report</html>' }),
        db,
      ),
    ).rejects.toThrow(/not a valid Interactive Brokers Flex report/);
  });

  test('SyncPortfolioReport fails clearly when the credential is missing', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types });
    const portfolio = addPortfolio(db);
    await expect(run(SyncPortfolioReportHandler.handler({ portfolio: Ref.make(portfolio) }), db)).rejects.toThrow(
      /Credential not found|missing the Flex/,
    );
  });

  test('an import materializes accounts, instruments, lots, transactions and valuations', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types });
    const portfolio = addPortfolio(db);

    const { materialized } = await run(
      ImportPortfolioReportHandler.handler({ portfolio: Ref.make(portfolio), xml }),
      db,
    );
    expect(materialized).toEqual({ accounts: 2, lots: 6, removedLots: 0, transactions: 8, valuations: 3 });
    expect(portfolio.baseCurrency).toBe('USD');

    // Two Flex accounts become two accounts, children of the portfolio.
    const accounts = await db.query(Filter.type(Finance.Account)).run();
    expect(accounts.map((account) => account.number).sort()).toEqual(['U0000001', 'U0000002']);
    expect(accounts.every((account) => Obj.getParent(account)?.id === portfolio.id)).toBe(true);
    expect(accounts[0]).toMatchObject({ institution: 'Interactive Brokers', kind: 'brokerage', currency: 'USD' });

    // Each account holds its own ACME lot; the two lots share one instrument.
    const lots = await runEffect(Ledger.lotsOf(portfolio), db);
    const acmeLots = lots.filter((lot) => lot.symbol === 'ACME' && !lot.sold);
    const accountOf = (lot: Finance.Lot) => accounts.find((account) => account.id === lot.account?.target?.id)?.number;
    expect(acmeLots.map(accountOf).sort()).toEqual(['U0000001', 'U0000001', 'U0000002']);
    expect(new Set(acmeLots.map((lot) => lot.instrument.target?.id)).size).toBe(1);
    expect(acmeLots.filter((lot) => accountOf(lot) === 'U0000002').map((lot) => Obj.getMeta(lot).keys)).toEqual([
      [{ source: IBKR_SOURCE, id: 'open/U0000002/1000001/5101' }],
    ]);
    const closed = lots.find((lot) => lot.sold);
    expect(closed).toMatchObject({ symbol: 'WIDG', quantity: 4, acquired: '2024-03-01', sold: '2026-05-21' });

    // The NYSE listing keys its instrument by conid, ISIN and its exchange-qualified ticker; no NASDAQ default.
    const instruments = await db.query(Filter.type(Finance.Instrument)).run();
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

    // Trades and cash transactions land in the portfolio's own feed, signed by their cash effect.
    const feed = await portfolio.feed.load();
    const transactions = await db.query(Query.select(Filter.type(Finance.Transaction)).from(feed)).run();
    const byId = (id: string) => transactions.find((transaction) => Obj.getMeta(transaction).keys[0]?.id === id);
    expect(byId('5001')).toMatchObject({ kind: 'buy', date: '2024-01-15', amount: -1501, quantity: 10, price: 150 });
    expect(byId('5010')).toMatchObject({ kind: 'sell', amount: 799, quantity: 4 });
    expect(byId('6001')).toMatchObject({ kind: 'dividend', amount: 12.5, symbol: 'ACME', date: '2025-03-15' });
    expect(byId('6101')).toMatchObject({ kind: 'withdrawal', amount: -200 });

    // One valuation per account per day: the equity summary's two days, and the fallback for the second account.
    const valuations = await db.query(Query.select(Filter.type(Finance.Valuation)).from(feed)).run();
    expect(
      valuations.map((valuation) => [accountOfRef(accounts, valuation.account), valuation.date, valuation.total]),
    ).toEqual(
      expect.arrayContaining([
        ['U0000001', '2025-12-30', 9390],
        ['U0000001', '2025-12-31', 9542.47],
        ['U0000002', '2025-12-31', 1100],
      ]),
    );
  });

  test('re-syncing overlapping reports records each transaction and valuation once', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types });
    const portfolio = addPortfolio(db);
    await run(SyncPortfolioReportHandler.handler({ portfolio: Ref.make(portfolio) }), db, credentials);

    // The next report repeats the old rows and adds one dividend.
    const overlapping = xml.replace(
      '</CashTransactions>',
      '<CashTransaction currency="USD" type="Dividends" symbol="ACME" conid="1000001" dateTime="20251215" amount="13" transactionID="6007" />\n</CashTransactions>',
    );
    globalThis.fetch = flexFetch(overlapping);
    const second = await run(SyncPortfolioReportHandler.handler({ portfolio: Ref.make(portfolio) }), db, credentials);
    expect(second.materialized).toMatchObject({ transactions: 1, valuations: 0, removedLots: 0 });

    const feed = await portfolio.feed.load();
    expect(await db.query(Query.select(Filter.type(Finance.Transaction)).from(feed)).run()).toHaveLength(9);
    expect(await db.query(Query.select(Filter.type(Finance.Valuation)).from(feed)).run()).toHaveLength(3);
    expect(await db.query(Filter.type(Finance.Account)).run()).toHaveLength(2);
    expect(await db.query(Filter.type(Finance.Instrument)).run()).toHaveLength(4);
    expect(await runEffect(Ledger.lotsOf(portfolio), db)).toHaveLength(6);
  }, 20_000);

  test('a partial sale updates the open lot in place; a closed position removes its lot', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types });
    const portfolio = addPortfolio(db);
    await run(ImportPortfolioReportHandler.handler({ portfolio: Ref.make(portfolio), xml }), db);
    const findLot = async (key: string) =>
      (await runEffect(Ledger.lotsOf(portfolio), db)).find((lot) =>
        Obj.getMeta(lot).keys.some((entry) => entry.id === key),
      );
    const before = await findLot('open/U0000001/1000001/5001');
    expect(before?.quantity).toBe(10);

    // 4 of the first ACME lot are sold; BOLT is sold entirely.
    const later = xml
      .replace(
        'position="10" markPrice="200" positionValue="2000"',
        'position="6" markPrice="200" positionValue="1200"',
      )
      .replace(/<OpenPosition [^>]*symbol="BOLT"[^>]*\/>\n/g, '');
    const { materialized } = await run(
      ImportPortfolioReportHandler.handler({ portfolio: Ref.make(portfolio), xml: later }),
      db,
    );
    expect(materialized.removedLots).toBe(1);

    const after = await findLot('open/U0000001/1000001/5001');
    expect(after?.id).toBe(before?.id);
    expect(after?.quantity).toBe(6);
    expect(await findLot('open/U0000001/1000003/5004')).toBeUndefined();
  });

  test('MaterializeReport rebuilds from a chosen stored report', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types });
    const portfolio = addPortfolio(db);
    const report = Obj.make(Ibkr.Report, { xml, fetchedAt: '2026-01-01T06:00:00.000Z' });
    await runEffect(Feed.append(await portfolio.feed.load(), [report]), db);

    const result = await run(
      MaterializeReportHandler.handler({ portfolio: Ref.make(portfolio), report: Ref.make(report) }),
      db,
    );
    expect(result).toMatchObject({ accounts: 2, lots: 6 });
    const again = await run(MaterializeReportHandler.handler({ portfolio: Ref.make(portfolio) }), db);
    expect(again).toMatchObject({ lots: 6, transactions: 0, valuations: 0 });
  });
});

describe('materialize helpers', () => {
  test('lot keys leave quantity out and are scoped by account', ({ expect }) => {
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

  test('a trade amount is the negated notional plus the (negative) commission', ({ expect }) => {
    expect(tradeAmount({ date: '', side: 'buy', symbol: 'A', quantity: 10, price: 150, commission: -1 })).toBe(-1501);
    expect(tradeAmount({ date: '', side: 'sell', symbol: 'A', quantity: -4, price: 200, commission: -1 })).toBe(799);
  });

  test('isoDate converts IBKR dates', ({ expect }) => {
    expect(isoDate('20250315;202000')).toBe('2025-03-15');
    expect(isoDate('20250315')).toBe('2025-03-15');
    expect(isoDate('2025-03-15')).toBe('2025-03-15');
    expect(isoDate(undefined)).toBeUndefined();
  });
});

const addPortfolio = (db: Database.Database): Finance.Portfolio =>
  db.add(Finance.makePortfolio({ name: 'Interactive Brokers', connector: IBKR_CONNECTOR_ID }));

const accountOfRef = (accounts: Finance.Account[], ref: Ref.Ref<Finance.Account> | undefined) =>
  accounts.find((account) => account.id === ref?.target?.id)?.number;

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

/** Serves nested `Operation.invoke` calls: MaterializeInstrument against `db`; any other operation has no handler. */
const operationLayer = (db: Database.Database) =>
  Layer.succeed(Operation.Service, {
    // `any`: the generic `invoke` returns each caller's own output type.
    invoke: (
      operation: Operation.Definition.Any,
      input?: unknown,
      _options?: Operation.InvokeOptions,
    ): Effect.Effect<any, Operation.NoHandlerError> =>
      operation.meta.key === FinanceOperation.MaterializeInstrument.meta.key
        ? Schema.decodeUnknownEffect(FinanceOperation.MaterializeInstrument.input)(input).pipe(
            Effect.flatMap(materializeInstrument.handler),
            Effect.orDie,
            Effect.provide(Database.layer(db)),
          )
        : Effect.fail(new Operation.NoHandlerError(operation.meta.key)),
    schedule: () => Effect.void,
    invokePromise: async () => ({ error: new Error('Not available') }),
  });

const runEffect = <T, E>(effect: Effect.Effect<T, E, Database.Service>, db: Database.Database): Promise<T> =>
  EffectEx.runPromise(effect.pipe(Effect.provide(Database.layer(db))));

/**
 * Runs a handler's Effect after satisfying its context. `opaqueHandler` erases the context to `any`, which
 * TypeScript cannot narrow to `never` even though the layers below satisfy it, so this test boundary asserts it.
 */
const run = <T>(
  effect: Effect.Effect<T, any, any>,
  db: Database.Database,
  creds: typeof credentials = [],
): Promise<T> =>
  EffectEx.runPromise(
    effect.pipe(
      Effect.provide(Layer.mergeAll(Database.layer(db), configuredCredentialsLayer(creds), operationLayer(db))),
    ) as Effect.Effect<T, any, never>,
  );
