//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as TestClock from 'effect/testing/TestClock';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import { Database, Feed, Ref } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';

import { FinanceOperationHandlerSet } from '#operations';
import { CompanyOperation, Finance, FinanceOperation } from '#types';

import * as Ledger from '../ledger/Ledger.ts';
import * as PriceCache from './PriceCache.ts';

/** The days of the price provider below: every day up to and including this one has a bar. */
const PROVIDER_TODAY = '2026-01-10';

/** Requests the provider below served, to show what the cache asks for. */
const requests: { symbol?: string; since?: string }[] = [];

/** A deterministic price provider for the `GetPriceHistory` contract: one close a day, `100 + day of month`. */
const TestPriceProvider = OperationHandlerSet.make(
  CompanyOperation.GetPriceHistory.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ symbol, since }) {
        requests.push({ symbol, since });
        const prices: CompanyOperation.PricePoint[] = [];
        for (let day = since ?? PROVIDER_TODAY; day <= PROVIDER_TODAY; day = PriceCache.addDays(day, 1)) {
          prices.push({ date: day, close: 100 + Number(day.slice(8, 10)) });
        }
        return { currency: 'USD', prices, source: 'Yahoo Finance' };
      }),
    ),
  ),
);

const TestLayer = AssistantTestLayer({
  operationHandlers: [FinanceOperationHandlerSet, TestPriceProvider],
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

  it.effect(
    'caches closed days once and extends only at the head',
    Effect.fnUntraced(
      function* ({ expect }) {
        requests.length = 0;
        const instrument = yield* Database.add(Finance.makeInstrument({ name: 'Apple', symbol: 'AAPL' }));
        const listing: PriceCache.Listing = { symbol: 'AAPL', instrument, from: '2026-01-05' };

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

        const feed = yield* Ledger.feedFor(PriceCache.PRICE_HISTORY_FEED);
        const stored = yield* Ledger.items(feed, Finance.Observation);
        const cacheKeys = stored.flatMap(Ledger.keysOf).filter((id) => id.startsWith('yahoo|'));
        expect(cacheKeys.sort()).toEqual([
          'yahoo|AAPL:2026-01-05',
          'yahoo|AAPL:2026-01-06',
          'yahoo|AAPL:2026-01-07',
          'yahoo|AAPL:2026-01-08',
          'yahoo|AAPL:2026-01-09',
        ]);
        expect(stored[0].labels).toEqual({ currency: 'USD' });
        const series = yield* PriceCache.load();
        expect(PriceCache.closeOn(series.get('AAPL') ?? [], '2026-01-09')).toBe(109);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'RefreshPriceHistory caches the instruments the space holds, and reruns add nothing',
    Effect.fnUntraced(
      function* ({ expect }) {
        requests.length = 0;
        yield* TestClock.setTime(Date.parse(`${PROVIDER_TODAY}T12:00:00Z`));
        const held = yield* Database.add(Finance.makeInstrument({ name: 'Apple', symbol: 'AAPL' }));
        yield* Database.add(Finance.makeInstrument({ name: 'Unheld', symbol: 'NOPE' }));
        const portfolio = yield* Database.add(Finance.makePortfolio({ name: 'Brokerage', baseCurrency: 'USD' }));
        const feed = yield* Database.load(portfolio.feed);
        yield* Feed.append(feed, [
          Finance.makeTransaction({
            kind: 'buy',
            date: '2026-01-06',
            amount: -100,
            currency: 'USD',
            symbol: 'AAPL',
            quantity: 1,
            instrument: Ref.make(held),
            key: { source: 'test', id: '1' },
          }),
        ]);

        const first = yield* Operation.invoke(FinanceOperation.RefreshPriceHistory, {});
        // The 6th to the 9th: the provider's day, the 10th, is today and may still be trading.
        expect(first).toEqual({ listings: 1, added: 4, failed: [] });
        expect(requests).toEqual([{ symbol: 'AAPL', since: '2026-01-06' }]);

        const again = yield* Operation.invoke(FinanceOperation.RefreshPriceHistory, {});
        expect(again.added).toBe(0);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});
