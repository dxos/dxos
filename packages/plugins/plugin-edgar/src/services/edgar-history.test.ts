//
// Copyright 2026 DXOS.org
//

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'vitest';

import { cagr, extractAnnualHistory } from './edgar-history.ts';
import { type GaapFacts } from './extract-edgar-fundamentals.ts';

const gaap: GaapFacts = JSON.parse(
  readFileSync(fileURLToPath(new URL('./__fixtures__/sec-companyfacts-aapl-annual.json', import.meta.url)), 'utf8'),
).facts['us-gaap'];

describe('extractAnnualHistory', () => {
  test('the last ten fiscal years, oldest first, named for the year they end in', ({ expect }) => {
    const years = extractAnnualHistory(gaap);
    expect(years.map(({ fiscalYear }) => fiscalYear)).toEqual([
      2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026,
    ]);
    expect(years.at(-1)?.end).toBe('2026-09-26');
  });

  test('fiscal 2026 from its 10-K, with free cash flow as operating cash flow less capex', ({ expect }) => {
    const latest = extractAnnualHistory(gaap).at(-1);
    expect(latest).toMatchObject({
      fiscalYear: 2026,
      revenue: 478_834_000_000,
      netIncome: 132_175_000_000,
      operatingCashFlow: 145_097_000_000,
      capex: 9_041_000_000,
      freeCashFlow: 145_097_000_000 - 9_041_000_000,
    });
  });

  test('revenue is read from each concept the company reported it under over the years', ({ expect }) => {
    const years = extractAnnualHistory(gaap, { years: 20 });
    // SalesRevenueNet before fiscal 2018, RevenueFromContractWithCustomerExcludingAssessedTax after.
    expect(years.find(({ fiscalYear }) => fiscalYear === 2012)?.revenue).toBe(156_508_000_000);
    expect(years.find(({ fiscalYear }) => fiscalYear === 2026)?.revenue).toBe(478_834_000_000);
    expect(years.every(({ revenue }) => revenue !== undefined)).toBe(true);
  });

  test('quarterly periods restated in annual reports do not become years or replace a year', ({ expect }) => {
    const years = extractAnnualHistory(gaap, { years: 20 });
    expect(new Set(years.map(({ fiscalYear }) => fiscalYear)).size).toBe(years.length);
    // Every Apple fiscal year ends in late September or early October.
    expect(years.every(({ end }) => /-(09|10)-\d\d$/.test(end))).toBe(true);
    // The 10-K for fiscal 2012 also reports its fourth quarter (35,966,000,000), which ends the same day.
    expect(years.find(({ end }) => end === '2012-09-29')?.revenue).toBe(156_508_000_000);
  });

  test('no facts, no years', ({ expect }) => {
    expect(extractAnnualHistory(undefined)).toEqual([]);
  });
});

describe('cagr', () => {
  test('compound annual growth, undefined without positive endpoints', ({ expect }) => {
    expect(cagr(100, 121, 2)).toBeCloseTo(0.1);
    expect(cagr(0, 121, 2)).toBeUndefined();
    expect(cagr(100, undefined, 2)).toBeUndefined();
  });
});
