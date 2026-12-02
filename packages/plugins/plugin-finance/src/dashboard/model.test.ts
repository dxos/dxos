//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { makeSamplePortfolio } from '../testing/sample.ts';
import { DEFAULT_VIEW, buildDashboard } from './model.ts';

describe('buildDashboard', () => {
  const sample = makeSamplePortfolio();

  test('default view leaves the bank account out and fills every panel', ({ expect }) => {
    const model = buildDashboard(sample, DEFAULT_VIEW);
    expect(model.accountOptions.map((option) => [option.id, option.selected])).toEqual([
      ['brokerage', true],
      ['retirement', true],
      ['checking', false],
    ]);
    expect(model.filtered).toBe(false);
    expect(model.hero.value).toBeGreaterThan(50_000);
    expect(model.hero.equity + model.hero.cash).toBeCloseTo(model.hero.value);
    expect(model.hero.mwr).toBeDefined();
    expect(model.chart.rows.length).toBeGreaterThan(300);
    expect(model.chart.rows[0].deposits).toBeDefined();
    expect(model.holdings.map((row) => row.symbol)).toContain('IWDA');
    expect(model.holdings.reduce((total, row) => total + row.weight, 0)).toBeCloseTo(1);
    expect(model.composition.map((slice) => slice.group)).toEqual(
      expect.arrayContaining(['etf', 'stock', 'bond', 'crypto', 'cash']),
    );
    expect(model.cashAndPnl.find((figure) => figure.id === 'dividends')?.value).toBeGreaterThan(0);
    expect(model.cashAndPnl.find((figure) => figure.id === 'realized')?.value).not.toBe(0);
    expect(model.quarters.length).toBeGreaterThan(8);
    expect(model.ledger.every((row) => row.account !== 'Checking')).toBe(true);
  });

  test('account filter narrows every panel and drops MWR', ({ expect }) => {
    const all = buildDashboard(sample, DEFAULT_VIEW);
    const retirement = buildDashboard(sample, { ...DEFAULT_VIEW, accounts: new Set(['retirement']) });
    expect(retirement.filtered).toBe(true);
    expect(retirement.hero.value).toBeLessThan(all.hero.value);
    expect(retirement.hero.mwr).toBeUndefined();
    expect(retirement.holdings.map((row) => row.symbol)).toEqual(['IWDA']);
    expect(new Set(retirement.ledger.map((row) => row.account))).toEqual(new Set(['Retirement']));
  });

  test('asset-class filter narrows holdings, composition and the hero value', ({ expect }) => {
    const stocks = buildDashboard(sample, { ...DEFAULT_VIEW, classes: new Set(['stock']) });
    expect(stocks.holdings.map((row) => row.symbol).sort()).toEqual(['AAPL', 'MSFT', 'NVDA']);
    expect(stocks.composition.map((slice) => slice.group)).toEqual(['stock']);
    expect(stocks.hero.cash).toBe(0);
    expect(stocks.hero.value).toBeCloseTo(stocks.holdings.reduce((total, row) => total + row.value, 0));
  });

  test('ledger tabs and composition groups', ({ expect }) => {
    const trades = buildDashboard(sample, { ...DEFAULT_VIEW, ledger: 'trades', composition: 'currency' });
    expect(new Set(trades.ledger.map((row) => row.kind))).toEqual(new Set(['buy', 'sell']));
    expect(trades.composition.map((slice) => slice.group).sort()).toEqual(['EUR', 'USD']);
    const twr = buildDashboard(sample, { ...DEFAULT_VIEW, mode: 'twr', range: 'ytd' });
    expect(twr.chart.start).toBe('2026-01-01');
    expect(twr.chart.rows[0].portfolio).toBe(0);
  });

  test('a portfolio with no valuations is valued from its holdings', ({ expect }) => {
    const model = buildDashboard({ ...sample, valuations: [] }, DEFAULT_VIEW);
    expect(model.hero.value).toBeCloseTo(model.holdings.reduce((total, row) => total + row.value, 0));
  });
});
