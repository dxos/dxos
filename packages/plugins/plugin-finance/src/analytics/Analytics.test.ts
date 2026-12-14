//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as Analytics from './Analytics.ts';

describe('Analytics', () => {
  test('dates: ranges, quarters and range starts', ({ expect }) => {
    expect(Analytics.dateRange('2026-02-27', '2026-03-02')).toEqual([
      '2026-02-27',
      '2026-02-28',
      '2026-03-01',
      '2026-03-02',
    ]);
    expect(Analytics.quarterOf('2026-09-30')).toBe('2026-Q3');
    expect(Analytics.rangeStart('ytd', '2020-01-01', '2026-05-10')).toBe('2026-01-01');
    expect(Analytics.rangeStart('5y', '2024-01-01', '2026-05-10')).toBe('2024-01-01');
    expect(Analytics.rangeStart('1y', '2020-01-01', '2026-05-10')).toBe('2025-05-10');
  });

  test('toBase prefers the amount’s own rate, then the latest rate', ({ expect }) => {
    const rates = Analytics.latestRates([
      { date: '2026-01-01', currency: 'eur', fxRate: 1.05 },
      { date: '2026-02-01', currency: 'EUR', fxRate: 1.1 },
    ]);
    expect(rates).toEqual({ EUR: 1.1 });
    expect(Analytics.toBase(100, 'USD', 'USD', rates)).toBe(100);
    expect(Analytics.toBase(100, 'EUR', 'USD', rates)).toBeCloseTo(110);
    expect(Analytics.toBase(100, 'EUR', 'USD', rates, 1.2)).toBeCloseTo(120);
  });

  test('navWalk carries each account forward and filters accounts', ({ expect }) => {
    const points = [
      { date: '2026-01-01', account: 'a', total: 100, cash: 10 },
      { date: '2026-01-02', account: 'b', total: 50 },
      { date: '2026-01-04', account: 'a', total: 120, cash: 5 },
    ];
    const nav = Analytics.navWalk(points);
    expect(nav.map((entry) => [entry.date, entry.total, entry.cash])).toEqual([
      ['2026-01-01', 100, 10],
      ['2026-01-02', 150, 10],
      ['2026-01-03', 150, 10],
      ['2026-01-04', 170, 5],
    ]);
    expect(
      Analytics.navWalk(points, { accounts: new Set(['b']), until: '2026-01-03' }).map((entry) => entry.total),
    ).toEqual([50, 50]);
  });

  test('twrSeries removes flows from performance and ignores artefacts', ({ expect }) => {
    const nav = [
      { date: '2026-01-01', value: 0 },
      { date: '2026-01-02', value: 1000 },
      { date: '2026-01-03', value: 1100 },
      // A 1000 deposit lands with a flat market: no return.
      { date: '2026-01-04', value: 2100 },
      { date: '2026-01-05', value: 2205 },
      // A missing valuation reads as a crash; it is an artefact.
      { date: '2026-01-06', value: 10 },
    ];
    const flows = new Map([
      ['2026-01-02', 1000],
      ['2026-01-04', 1000],
    ]);
    const twr = Analytics.twrSeries(nav, flows);
    expect(twr[2].value).toBeCloseTo(0.1);
    expect(twr[3].value).toBeCloseTo(0.1);
    expect(twr[4].value).toBeCloseTo(1.1 * 1.05 - 1);
    expect(twr[5].value).toBeCloseTo(1.1 * 1.05 - 1);
  });

  test('twrSeries waits for a measured value before counting a flow', ({ expect }) => {
    // Weekly valuations: a deposit lands mid-week, on a day whose value is carried forward.
    const nav = [
      { date: '2026-01-02', value: 1000 },
      { date: '2026-01-05', value: 1000, observed: false },
      { date: '2026-01-06', value: 1000, observed: false },
      { date: '2026-01-09', value: 2100 },
    ];
    const twr = Analytics.twrSeries(nav, new Map([['2026-01-05', 1000]]));
    // Without the deferral, the carried day would read as a 100% loss of the deposit (an artefact) and the
    // measured day as a 110% gain (also discarded), or worse, as a chain of a loss and a gain.
    expect(twr[1].value).toBe(0);
    expect(twr[3].value).toBeCloseTo(0.1);
  });

  test('navWalk marks carried days as unobserved', ({ expect }) => {
    const nav = Analytics.navWalk([
      { date: '2026-01-02', account: 'a', total: 10 },
      { date: '2026-01-04', account: 'a', total: 12 },
    ]);
    expect(nav.map((entry) => entry.observed)).toEqual([true, false, true]);
  });

  test('xirr finds the money-weighted rate', ({ expect }) => {
    expect(
      Analytics.xirr([
        { date: '2025-01-01', amount: -1000 },
        { date: '2026-01-01', amount: 1100 },
      ]),
    ).toBeCloseTo(0.1, 2);
    // Money added late earns for less time, so the rate is higher than the simple return.
    const rate = Analytics.xirr(
      Analytics.xirrFlows(
        [
          { date: '2025-01-01', account: 'a', amount: 1000 },
          { date: '2025-07-01', account: 'a', amount: 1000 },
        ],
        2150,
        '2026-01-01',
      ),
    );
    expect(rate).toBeGreaterThan(0.075);
    expect(rate).toBeLessThan(0.11);
    expect(Analytics.xirr([{ date: '2025-01-01', amount: -1000 }])).toBeUndefined();
  });

  test('simple and annualized returns', ({ expect }) => {
    expect(Analytics.simpleReturn(1200, 1000)).toBeCloseTo(0.2);
    expect(Analytics.simpleReturn(1200, 0)).toBeUndefined();
    expect(Analytics.annualize(0.21, 730)).toBeCloseTo(0.1, 2);
    expect(Analytics.annualize(0.05, 10)).toBeUndefined();
  });

  test('chartRows re-bases each mode to the first visible day', ({ expect }) => {
    const nav = [
      { date: '2026-01-01', value: 1000 },
      { date: '2026-01-02', value: 1100 },
      { date: '2026-01-03', value: 1650 },
    ];
    const flows = [
      { date: '2026-01-01', account: 'a', amount: 1000 },
      { date: '2026-01-03', account: 'a', amount: 500 },
    ];
    expect(Analytics.chartRows('value', nav, flows, '2026-01-02')).toEqual([
      { date: '2026-01-02', portfolio: 1100, deposits: 1000 },
      { date: '2026-01-03', portfolio: 1650, deposits: 1500 },
    ]);
    const twr = Analytics.chartRows('twr', nav, flows, '2026-01-02');
    expect(twr[0].portfolio).toBe(0);
    expect(twr[1].portfolio).toBeCloseTo((1650 - 500 - 1100) / 1100);
    const gain = Analytics.chartRows('return', nav, flows, '2026-01-02');
    expect(gain[1].portfolio).toBeCloseTo((1650 - 1600) / 1600);
  });

  test('profitAndLoss buckets the ledger', ({ expect }) => {
    const entries: Analytics.Entry[] = [
      { date: '2026-01-01', account: 'a', kind: 'deposit', amount: 5000 },
      { date: '2026-01-02', account: 'a', kind: 'buy', amount: -3000, commission: 2 },
      { date: '2026-02-01', account: 'a', kind: 'dividend', amount: 30 },
      { date: '2026-02-01', account: 'a', kind: 'tax', amount: -4.5 },
      { date: '2026-03-01', account: 'a', kind: 'fee', amount: -10 },
      { date: '2026-03-02', account: 'a', kind: 'interest', amount: 3 },
      { date: '2026-04-01', account: 'a', kind: 'withdrawal', amount: -1000 },
    ];
    expect(Analytics.profitAndLoss(entries, { unrealized: 250, realized: 40 })).toEqual({
      unrealized: 250,
      realized: 40,
      dividends: 30,
      interest: 3,
      tax: 4.5,
      fees: 12,
      deposits: 5000,
      withdrawals: 1000,
      netDeposits: 4000,
    });
    expect(Analytics.costsBy(entries, (entry) => entry.kind)).toEqual([
      { group: 'fee', value: 10 },
      { group: 'buy', value: 2 },
    ]);
  });

  test('composition weights groups', ({ expect }) => {
    const slices = Analytics.composition(
      [
        { currency: 'USD', value: 300 },
        { currency: 'EUR', value: 100 },
        { currency: 'USD', value: 600 },
      ],
      (entry) => entry.currency,
      (entry) => entry.value,
    );
    expect(slices).toEqual([
      { group: 'USD', value: 900, weight: 0.9 },
      { group: 'EUR', value: 100, weight: 0.1 },
    ]);
  });

  test('quarterly chains returns across quarters and separates gains from flows', ({ expect }) => {
    const nav = [
      { date: '2026-03-30', value: 1000 },
      { date: '2026-03-31', value: 1000 },
      { date: '2026-04-01', value: 1600 },
      { date: '2026-06-30', value: 1650 },
    ];
    const flows = [{ date: '2026-04-01', account: 'a', amount: 500 }];
    const [first, second] = Analytics.quarterly(nav, flows);
    expect(first).toMatchObject({ quarter: '2026-Q1', start: 1000, end: 1000, gain: 0, twr: 0 });
    expect(second).toMatchObject({ quarter: '2026-Q2', start: 1000, flows: 500, end: 1650, gain: 150 });
    expect(second.twr).toBeCloseTo(1.1 * (1650 / 1600) - 1);
  });

  test('cumulativeFlows runs per account by month', ({ expect }) => {
    expect(
      Analytics.cumulativeFlows([
        { date: '2026-01-05', account: 'a', amount: 100 },
        { date: '2026-02-05', account: 'b', amount: 50 },
        { date: '2026-02-06', account: 'a', amount: -20 },
      ]),
    ).toEqual([
      { month: '2026-01', totals: { a: 100 } },
      { month: '2026-02', totals: { a: 80, b: 50 } },
    ]);
  });
});
