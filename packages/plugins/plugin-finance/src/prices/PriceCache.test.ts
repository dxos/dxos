//
// Copyright 2026 DXOS.org
//

import { beforeEach, describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as TestClock from 'effect/testing/TestClock';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import * as Operation from '@dxos/compute/Operation';
import * as Service from '@dxos/compute/Service';
import { Database, Feed, Filter, Obj, Ref } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';

import { FinanceOperationHandlerSet } from '#operations';
import { CompanyOperation, Finance, FinanceOperation, PriceSource } from '#types';

import * as Ledger from '../ledger/Ledger.ts';
import * as PriceCache from './PriceCache.ts';

/** The days of the price provider below: every day up to and including this one has a bar. */
const PROVIDER_TODAY = '2026-01-10';

/** A request the provider below served, to show what the cache asks for. */
type PriceRequest = { symbol?: string; since?: string };

/**
 * A deterministic price source, as a market-data plugin provides one, recording what it serves in `requests`: one
 * close a day, `100 + day of month` for a listing (in złoty for a Warsaw `.WA` symbol, else dollars) and 0.25 for an
 * FX pair.
 */
const makeTestPriceSource = (requests: PriceRequest[]) =>
  Service.provideInstance(PriceSource.Contract, {
    id: 'test',
    lifecycle: 'application',
    metadata: { name: 'Yahoo Finance', assetClasses: Finance.AssetClass.literals },
    make: () =>
      Layer.succeed(PriceSource.Contract, {
        history: ({ symbol, since }) => {
          requests.push({ symbol, since });
          const fx = symbol.endsWith('=X');
          const prices: CompanyOperation.PricePoint[] = [];
          for (let day = since ?? PROVIDER_TODAY; day <= PROVIDER_TODAY; day = PriceCache.addDays(day, 1)) {
            prices.push({ date: day, close: fx ? 0.25 : 100 + Number(day.slice(8, 10)) });
          }
          const currency = fx ? symbol.slice(3, 6) : symbol.endsWith('.WA') ? 'PLN' : 'USD';
          return Effect.succeed({ currency, prices, source: 'Yahoo Finance' });
        },
      }),
  });

const makeTestLayer = (requests: PriceRequest[]) =>
  AssistantTestLayer({
    operationHandlers: [FinanceOperationHandlerSet],
    serviceProviders: [makeTestPriceSource(requests)],
    types: [
      Feed.Feed,
      Finance.Account,
      Finance.Instrument,
      Finance.Lot,
      Finance.Observation,
      Finance.Portfolio,
      Finance.Transaction,
    ],
    disableLlmMemoization: true,
  });

describe('PriceCache', () => {
  const requests: PriceRequest[] = [];
  const TestLayer = makeTestLayer(requests);
  // Each test asserts only the requests it caused.
  beforeEach(() => {
    requests.length = 0;
  });

  describe('fetchFrom', () => {
    it('fetches an uncached listing from the first day wanted', ({ expect }) => {
      expect(PriceCache.fetchFrom({ from: '2026-01-02', today: '2026-01-10' })).toBe('2026-01-02');
    });

    it('extends a cached listing at its head only', ({ expect }) => {
      const cached = [
        { date: '2026-01-02', close: 1 },
        { date: '2026-01-05', close: 2 },
      ];
      expect(PriceCache.fetchFrom({ from: '2026-01-02', cached, today: '2026-01-10' })).toBe('2026-01-06');
    });

    it('fetches nothing when the cache reaches yesterday', ({ expect }) => {
      const cached = [{ date: '2026-01-09', close: 1 }];
      expect(PriceCache.fetchFrom({ from: '2026-01-09', cached, today: '2026-01-10' })).toBeUndefined();
    });

    it('backfills a listing wanted from before its first cached day', ({ expect }) => {
      const cached = [{ date: '2026-01-05', close: 1 }];
      expect(PriceCache.fetchFrom({ from: '2026-01-01', cached, today: '2026-01-10' })).toBe('2026-01-01');
    });
  });

  describe('closeOn', () => {
    const closes = [
      { date: '2026-01-02', close: 10 },
      { date: '2026-01-05', close: 11 },
      { date: '2026-01-06', close: 12 },
    ];

    it('carries the last close over days without one', ({ expect }) => {
      expect(PriceCache.closeOn(closes, '2026-01-04')).toBe(10);
      expect(PriceCache.closeOn(closes, '2026-01-05')).toBe(11);
      expect(PriceCache.closeOn(closes, '2026-02-01')).toBe(12);
    });

    it('has no close before the first one', ({ expect }) => {
      expect(PriceCache.closeOn(closes, '2026-01-01')).toBeUndefined();
    });
  });

  it('keys closes by provider, symbol and day', ({ expect }) => {
    expect(PriceCache.cacheKey(PriceCache.providerKey('Yahoo Finance'), 'AAPL', '2026-01-02')).toEqual({
      source: 'yahoo',
      id: 'AAPL:2026-01-02',
    });
  });

  it('wants each instrument from its first transaction or lot', ({ expect }) => {
    const days = PriceCache.firstDays(
      [
        { instrument: 'a', date: '2026-03-01T10:00:00Z' },
        { instrument: 'a', date: '2026-02-01' },
        { date: '2025-01-01' },
      ],
      [{ instrument: 'b', acquired: '2025-06-01' }, { instrument: 'c' }],
      '2025-12-31',
    );
    expect(Object.fromEntries(days)).toEqual({ a: '2026-02-01', b: '2025-06-01', c: '2025-12-31' });
  });

  describe('FX', () => {
    it('lists one pair per foreign currency and base, from the earliest portfolio needing it', ({ expect }) => {
      const pairs = PriceCache.fxPairs([
        { base: 'USD', from: '2024-01-01', currencies: ['USD', 'PLN', 'EUR'] },
        { base: 'USD', from: '2023-06-01', currencies: ['PLN', 'GBp'] },
        { base: 'PLN', from: '2025-01-01', currencies: ['PLN'] },
      ]);
      expect(pairs).toEqual([
        { pair: 'PLNUSD', symbol: 'PLNUSD=X', from: '2023-06-01' },
        { pair: 'EURUSD', symbol: 'EURUSD=X', from: '2024-01-01' },
        { pair: 'GBPUSD', symbol: 'GBPUSD=X', from: '2023-06-01' },
      ]);
      expect(PriceCache.fxPairOf('PLNUSD=X')).toBe('PLNUSD');
      expect(PriceCache.fxPairOf('BTC-USD')).toBeUndefined();
    });

    const closes = new Map([
      [
        'PLNUSD=X',
        [
          { date: '2026-01-02', close: 0.25 },
          { date: '2026-01-05', close: 0.26 },
        ],
      ],
      ['USDEUR=X', [{ date: '2026-01-02', close: 0.8 }]],
      ['GBPUSD=X', [{ date: '2026-01-02', close: 1.25 }]],
    ]);

    it('converts with the direct pair, carried over days without a close', ({ expect }) => {
      expect(PriceCache.rateOn(closes, 'PLN', 'USD', '2026-01-04')).toBe(0.25);
      expect(PriceCache.rateOn(closes, 'PLN', 'USD', '2026-01-06')).toBe(0.26);
    });

    it('converts with the inverse of the reverse pair', ({ expect }) => {
      expect(PriceCache.rateOn(closes, 'EUR', 'USD', '2026-01-04')).toBe(1.25);
    });

    it('converts a quote in pence', ({ expect }) => {
      expect(PriceCache.rateOn(closes, 'GBp', 'USD', '2026-01-04')).toBe(0.0125);
    });

    it('is one in the base currency and unknown without a pair', ({ expect }) => {
      expect(PriceCache.rateOn(closes, 'USD', 'USD', '2026-01-04')).toBe(1);
      expect(PriceCache.rateOn(closes, 'CHF', 'USD', '2026-01-04')).toBeUndefined();
      expect(PriceCache.rateOn(closes, 'PLN', 'USD', '2026-01-01')).toBeUndefined();
    });
  });

  it.effect(
    'caches closed days once and extends only at the head',
    Effect.fnUntraced(
      function* ({ expect }) {
        const instrument = yield* Database.add(Finance.makeInstrument({ name: 'Apple', symbol: 'AAPL' }));
        const listing: PriceCache.Listing = { instrument, from: '2026-01-05' };

        const first = yield* PriceCache.refresh([listing], { today: '2026-01-08' });
        // Today's bar may belong to a session still open, so only 5, 6 and 7 January are stored.
        expect(first).toEqual({ listings: 1, added: 3, failed: [] });

        const again = yield* PriceCache.refresh([listing], { today: '2026-01-08' });
        expect(again.added).toBe(0);

        const later = yield* PriceCache.refresh([listing], { today: '2026-01-10' });
        expect(later.added).toBe(2);
        expect(requests).toEqual([
          { symbol: 'AAPL', since: '2026-01-05' },
          { symbol: 'AAPL', since: '2026-01-08' },
        ]);

        const stored = yield* Ledger.items(yield* Ledger.instrumentFeed(instrument), Finance.Observation);
        const cacheKeys = stored.flatMap(Ledger.keysOf).filter((id) => id.startsWith('yahoo|'));
        expect(cacheKeys.sort()).toEqual([
          'yahoo|AAPL:2026-01-05',
          'yahoo|AAPL:2026-01-06',
          'yahoo|AAPL:2026-01-07',
          'yahoo|AAPL:2026-01-08',
          'yahoo|AAPL:2026-01-09',
        ]);
        expect(stored[0].labels).toEqual({ currency: 'USD', instrument: instrument.id });
        const book = yield* PriceCache.load();
        expect(PriceCache.closeOn(book.closes.get(instrument.id) ?? [], '2026-01-09')).toBe(109);
        expect(book.currencies.get(instrument.id)).toBe('USD');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'RefreshPriceHistory caches the instruments the space holds and the FX they need, and reruns add nothing',
    Effect.fnUntraced(
      function* ({ expect }) {
        yield* TestClock.setTime(Date.parse(`${PROVIDER_TODAY}T12:00:00Z`));
        const apple = yield* Database.add(Finance.makeInstrument({ name: 'Apple', symbol: 'AAPL' }));
        const cdr = yield* Database.add(Finance.makeInstrument({ name: 'CD Projekt', symbol: 'CDR.WA' }));
        yield* Database.add(Finance.makeInstrument({ name: 'Unheld', symbol: 'NOPE' }));
        const portfolio = yield* Database.add(Finance.makePortfolio({ name: 'Brokerage', baseCurrency: 'USD' }));
        const account = yield* Database.add(
          Finance.makeAccount({ [Obj.Parent]: portfolio, name: 'Brokerage', institution: 'Example' }),
        );
        yield* Ledger.appendTransactions(account, [
          Finance.makeTransaction({
            account: Ref.make(account),
            kind: 'buy',
            date: '2026-01-06',
            amount: -100,
            currency: 'USD',
            symbol: 'AAPL',
            quantity: 1,
            instrument: Ref.make(apple),
            key: { source: 'test', id: '1' },
          }),
          // Bought with dollars, but quoted in złoty: the quote currency comes from the cached closes.
          Finance.makeTransaction({
            account: Ref.make(account),
            kind: 'buy',
            date: '2026-01-07',
            amount: -100,
            currency: 'USD',
            symbol: 'CDR.WA',
            quantity: 1,
            instrument: Ref.make(cdr),
            key: { source: 'test', id: '2' },
          }),
        ]);

        const first = yield* Operation.invoke(FinanceOperation.RefreshPriceHistory, {});
        // Days before the provider's last, the 10th, which is today and may still be trading.
        expect(first).toEqual({ listings: 3, added: 4 + 3 + 4, failed: [] });
        expect(requests).toEqual([
          { symbol: 'AAPL', since: '2026-01-06' },
          { symbol: 'CDR.WA', since: '2026-01-07' },
          { symbol: 'PLNUSD=X', since: '2026-01-06' },
        ]);
        const book = yield* PriceCache.load();
        expect(PriceCache.rateOn(book.fx, 'PLN', 'USD', '2026-01-09')).toBe(0.25);
        // The pair is an instrument with its own feed, and never a holding.
        const fx = (yield* Database.query(Filter.type(Finance.Instrument)).run).filter(Finance.isFxInstrument);
        expect(fx.map((instrument) => instrument.symbol)).toEqual(['PLNUSD=X']);
        expect(book.closes.get(fx[0].id)).toHaveLength(4);

        // The summary values holdings at the last cached close: AAPL at 109 and CD Projekt at 109 PLN × 0.25.
        const summary = yield* Operation.invoke(FinanceOperation.GetPortfolioSummary, {
          portfolio: Ref.make(portfolio),
        });
        expect(summary.holdings.map(({ symbol, value, currency }) => ({ symbol, value, currency }))).toEqual([
          { symbol: 'AAPL', value: 109, currency: 'USD' },
          { symbol: 'CDR.WA', value: 109, currency: 'PLN' },
        ]);
        expect(summary.total).toBeCloseTo(109 + 27.25 - 200);
        expect(summary.valuedAt).toBe(PROVIDER_TODAY);

        const again = yield* Operation.invoke(FinanceOperation.RefreshPriceHistory, {});
        expect(again.added).toBe(0);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    "GetPortfolioSummary values the days after a report as the report plus the ledger's change",
    Effect.fnUntraced(
      function* ({ expect }) {
        yield* TestClock.setTime(Date.parse(`${PROVIDER_TODAY}T12:00:00Z`));
        const apple = yield* Database.add(Finance.makeInstrument({ name: 'Apple', symbol: 'AAPL' }));
        const portfolio = yield* Database.add(Finance.makePortfolio({ name: 'Brokerage', baseCurrency: 'USD' }));
        const account = yield* Database.add(
          Finance.makeAccount({ [Obj.Parent]: portfolio, name: 'Brokerage', institution: 'Example' }),
        );
        yield* Ledger.appendTransactions(account, [
          Finance.makeTransaction({
            account: Ref.make(account),
            kind: 'buy',
            date: '2026-01-06',
            amount: 0,
            currency: 'USD',
            symbol: 'AAPL',
            quantity: 1,
            price: 106,
            instrument: Ref.make(apple),
            key: { source: 'test', id: '1' },
          }),
        ]);
        // The broker states far more than the one share the ledger knows: positions came in from elsewhere.
        yield* Ledger.appendValuations(account, [
          Obj.make(Finance.Valuation, {
            [Obj.Meta]: { keys: [{ source: 'test', id: 'v1' }] },
            account: Ref.make(account),
            date: '2026-01-08',
            currency: 'USD',
            total: 5_000,
          }),
        ]);
        yield* Operation.invoke(FinanceOperation.RefreshPriceHistory, {});
        const summary = yield* Operation.invoke(FinanceOperation.GetPortfolioSummary, {
          portfolio: Ref.make(portfolio),
        });
        // 5,000 on the 8th, when the share closed at 108; it closed at 109 on the 9th.
        expect(summary.total).toBe(5_001);
        expect(summary.valuedAt).toBe(PROVIDER_TODAY);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'keeps a series per instrument: two listings of one symbol stay apart, and a renamed symbol keeps its history',
    Effect.fnUntraced(
      function* ({ expect }) {
        const london = yield* Database.add(Finance.makeInstrument({ name: 'Acme', symbol: 'ACME', exchange: 'LSE' }));
        const newYork = yield* Database.add(Finance.makeInstrument({ name: 'Acme', symbol: 'ACME', exchange: 'NYSE' }));
        yield* PriceCache.refresh(
          [
            { instrument: london, from: '2026-01-05' },
            { instrument: newYork, from: '2026-01-07' },
          ],
          { today: '2026-01-09' },
        );
        expect(london.feed && newYork.feed && Ledger.targetId(london.feed) !== Ledger.targetId(newYork.feed)).toBe(
          true,
        );
        const book = yield* PriceCache.load();
        expect(book.closes.get(london.id)?.map((close) => close.date)).toEqual([
          '2026-01-05',
          '2026-01-06',
          '2026-01-07',
          '2026-01-08',
        ]);
        expect(book.closes.get(newYork.id)?.map((close) => close.date)).toEqual(['2026-01-07', '2026-01-08']);

        Obj.update(london, (london) => {
          london.symbol = 'ACME2';
        });
        const renamed = yield* PriceCache.refresh([{ instrument: london, from: '2026-01-05' }], {
          today: '2026-01-10',
        });
        // Only the new day is fetched, under the new symbol; the days cached under the old one are still its history.
        expect(renamed.added).toBe(1);
        expect(requests.at(-1)).toEqual({ symbol: 'ACME2', since: '2026-01-09' });
        expect((yield* PriceCache.load()).closes.get(london.id)).toHaveLength(5);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'moves the closes of the legacy space feed to the instruments they price, once',
    Effect.fnUntraced(
      function* ({ expect }) {
        const apple = yield* Database.add(Finance.makeInstrument({ name: 'Apple', symbol: 'AAPL' }));
        yield* Database.add(Finance.makeInstrument({ name: 'Acme', symbol: 'ACME', exchange: 'LSE' }));
        yield* Database.add(Finance.makeInstrument({ name: 'Acme', symbol: 'ACME', exchange: 'NYSE' }));
        const legacyClose = (symbol: string, date: string, close: number, currency: string) =>
          Finance.makeObservation({
            key: PriceCache.cacheKey('yahoo', symbol, date),
            kind: 'price',
            symbol,
            date,
            values: { close },
            labels: { currency },
          });
        const legacy = yield* Ledger.feedFor(PriceCache.LEGACY_PRICE_HISTORY_FEED);
        yield* Feed.append(legacy, [
          legacyClose('AAPL', '2026-01-05', 105, 'USD'),
          legacyClose('AAPL', '2026-01-06', 106, 'USD'),
          // Two instruments have this symbol, so nothing says whose closes these are.
          legacyClose('ACME', '2026-01-05', 7, 'USD'),
          legacyClose('GONE', '2026-01-05', 9, 'USD'),
          legacyClose('PLNUSD=X', '2026-01-05', 0.25, 'USD'),
        ]);
        // An earlier run that stopped after appending one close and before removing it from the legacy feed.
        yield* Feed.append(yield* Ledger.instrumentFeed(apple), [
          Finance.makeObservation({
            key: PriceCache.cacheKey('yahoo', 'AAPL', '2026-01-05'),
            kind: 'price',
            symbol: 'AAPL',
            date: '2026-01-05',
            values: { close: 105 },
            labels: { currency: 'USD', instrument: apple.id },
          }),
        ]);
        yield* Database.flush();

        expect(yield* PriceCache.migrateLegacy()).toEqual({ moved: 3, dropped: 2 });
        const book = yield* PriceCache.load();
        expect(book.closes.get(apple.id)).toEqual([
          { date: '2026-01-05', close: 105 },
          { date: '2026-01-06', close: 106 },
        ]);
        expect(book.currencies.get(apple.id)).toBe('USD');
        expect(PriceCache.rateOn(book.fx, 'PLN', 'USD', '2026-01-06')).toBe(0.25);
        const [pair] = (yield* Database.query(Filter.type(Finance.Instrument)).run).filter(Finance.isFxInstrument);
        expect(pair).toMatchObject({ symbol: 'PLNUSD=X', assetClass: 'fx', currency: 'USD' });
        expect(Ledger.keysOf(pair)).toEqual(['fx|PLNUSD']);

        expect(yield* Ledger.findFeed(PriceCache.LEGACY_PRICE_HISTORY_FEED)).toBeUndefined();
        expect(yield* PriceCache.migrateLegacy()).toEqual({ moved: 0, dropped: 0 });
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});
