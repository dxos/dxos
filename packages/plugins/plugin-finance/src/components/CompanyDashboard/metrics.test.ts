//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { companyFixture } from '../../testing/company.ts';
import { companyMetrics } from './metrics.ts';

describe('companyMetrics', () => {
  test('valuation and quality from the latest fiscal year and price', ({ expect }) => {
    const { financials, prices } = companyFixture();
    const metrics = companyMetrics(financials, prices.prices);
    const last = financials.years[financials.years.length - 1];
    const price = prices.prices[prices.prices.length - 1].close;
    expect(metrics.price).toBe(price);
    expect(metrics.marketCap).toBeCloseTo(price * (financials.sharesOutstanding ?? 0));
    expect(metrics.pe).toBeCloseTo((metrics.marketCap ?? 0) / (last.netIncome ?? 1));
    expect(metrics.netMargin).toBeCloseTo((last.netIncome ?? 0) / (last.revenue ?? 1));
    expect(metrics.cagrYears).toBe(5);
    const fiveYearsAgo = financials.years[financials.years.length - 6];
    expect(metrics.revenueCagr).toBeCloseTo(((last.revenue ?? 0) / (fiveYearsAgo.revenue ?? 1)) ** (1 / 5) - 1);
    expect(metrics.priceChange).toBeDefined();
  });

  test('nothing loaded yet', ({ expect }) => {
    const metrics = companyMetrics(undefined, undefined);
    expect(metrics.marketCap).toBeUndefined();
    expect(metrics.cagrYears).toBe(0);
  });
});
