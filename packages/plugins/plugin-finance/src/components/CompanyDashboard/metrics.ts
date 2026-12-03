//
// Copyright 2026 DXOS.org
//

import { type CompanyOperation } from '#types';

export type CompanyMetrics = {
  readonly last?: CompanyOperation.AnnualFinancials;
  readonly price?: number;
  /** Change over the last year of prices. */
  readonly priceChange?: number;
  readonly marketCap?: number;
  readonly pe?: number;
  readonly ps?: number;
  readonly pb?: number;
  readonly netMargin?: number;
  readonly roe?: number;
  readonly fcfYield?: number;
  readonly revenueCagr?: number;
  /** Years the revenue growth spans. */
  readonly cagrYears: number;
};

const ratio = (numerator: number | undefined, denominator: number | undefined) =>
  numerator === undefined || denominator === undefined || denominator === 0 ? undefined : numerator / denominator;

/** Years the revenue growth figure looks back over, as the dashboards it imitates show. */
const CAGR_YEARS = 5;

/**
 * Valuation and quality figures from the latest fiscal year and the latest price: market cap from the cover page's
 * share count (else the year's diluted shares), multiples against the latest year, and revenue growth over five years.
 */
export const companyMetrics = (
  financials: CompanyOperation.CompanyFinancials | undefined,
  prices: readonly CompanyOperation.PricePoint[] | undefined,
): CompanyMetrics => {
  const years = financials?.years ?? [];
  const last = years[years.length - 1];
  const latest = prices?.[prices.length - 1];
  const price = latest?.close;
  let priceChange: number | undefined;
  if (latest && prices) {
    const yearAgo = new Date(latest.date);
    yearAgo.setUTCFullYear(yearAgo.getUTCFullYear() - 1);
    const cutoff = yearAgo.toISOString().slice(0, 10);
    const base = prices.find((point) => point.date >= cutoff);
    priceChange = base && base.close > 0 ? latest.close / base.close - 1 : undefined;
  }
  const shares = financials?.sharesOutstanding ?? last?.dilutedShares;
  const marketCap = price !== undefined && shares !== undefined ? price * shares : undefined;
  const span = Math.min(CAGR_YEARS, years.length - 1);
  const first = years[years.length - 1 - span];
  const revenueCagr =
    span > 0 && first?.revenue && last?.revenue && first.revenue > 0 && last.revenue > 0
      ? (last.revenue / first.revenue) ** (1 / span) - 1
      : undefined;
  return {
    last,
    price,
    priceChange,
    marketCap,
    pe: last?.netIncome && last.netIncome > 0 ? ratio(marketCap, last.netIncome) : undefined,
    ps: ratio(marketCap, last?.revenue),
    pb: last?.equity && last.equity > 0 ? ratio(marketCap, last.equity) : undefined,
    netMargin: ratio(last?.netIncome, last?.revenue),
    roe: last?.equity && last.equity > 0 ? ratio(last.netIncome, last.equity) : undefined,
    fcfYield: ratio(last?.freeCashFlow, marketCap),
    revenueCagr,
    cagrYears: Math.max(span, 0),
  };
};
