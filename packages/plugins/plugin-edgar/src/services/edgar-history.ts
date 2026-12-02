//
// Copyright 2026 DXOS.org
//

import type * as CompanyOperation from '@dxos/plugin-finance/CompanyOperation';

import { type GaapFacts } from './extract-edgar-fundamentals.ts';

type Fact = { start?: string; end: string; val: number; form?: string; filed: string };

/** Concepts per field, as companies have reported them over time; the latest filing for a period wins. */
const DURATION_CONCEPTS = {
  revenue: ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet'],
  grossProfit: ['GrossProfit'],
  operatingIncome: ['OperatingIncomeLoss'],
  netIncome: ['NetIncomeLoss', 'ProfitLoss'],
  eps: ['EarningsPerShareDiluted', 'EarningsPerShareBasic'],
  operatingCashFlow: ['NetCashProvidedByUsedInOperatingActivities'],
  capex: ['PaymentsToAcquirePropertyPlantAndEquipment'],
  dividendsPaid: ['PaymentsOfDividends', 'PaymentsOfDividendsCommonStock'],
  dilutedShares: ['WeightedAverageNumberOfDilutedSharesOutstanding'],
} as const;

const INSTANT_CONCEPTS = {
  cash: ['CashAndCashEquivalentsAtCarryingValue'],
  longTermDebt: ['LongTermDebt', 'LongTermDebtNoncurrent'],
  equity: ['StockholdersEquity'],
  assets: ['Assets'],
  liabilities: ['Liabilities'],
} as const;

const UNIT_KEYS = ['USD', 'USD/shares', 'shares'];

const ANNUAL_FORMS = new Set(['10-K', '10-K/A', '20-F', '40-F']);

const DAY_MS = 24 * 60 * 60 * 1000;

/** A year-long period: annual filings also restate quarters, which must not count as a year. */
const isAnnual = (fact: Fact) => {
  if (!fact.start) {
    return false;
  }
  const days = (Date.parse(fact.end) - Date.parse(fact.start)) / DAY_MS;
  return days >= 340 && days <= 380;
};

const factsOf = (facts: GaapFacts, concepts: readonly string[]): Fact[] =>
  concepts.flatMap((concept) =>
    UNIT_KEYS.flatMap((unit) => facts[concept]?.units?.[unit] ?? []).filter(
      (fact) => fact.form === undefined || ANNUAL_FORMS.has(fact.form),
    ),
  );

/** The value per period end, from the latest filing that reports it (restatements replace earlier figures). */
const byEnd = (facts: readonly Fact[]): Map<string, number> => {
  const latest = new Map<string, Fact>();
  for (const fact of facts) {
    const current = latest.get(fact.end);
    if (!current || fact.filed.localeCompare(current.filed) > 0) {
      latest.set(fact.end, fact);
    }
  }
  return new Map([...latest].map(([end, fact]) => [end, fact.val]));
};

/**
 * A company's last `years` fiscal years from SEC EDGAR company facts: income and cash-flow lines from year-long periods
 * in annual reports, balance-sheet lines at each year's end, and free cash flow as operating cash flow less capital
 * expenditure. Oldest first.
 */
export const extractAnnualHistory = (
  gaap: GaapFacts | undefined,
  { years = 10 }: { years?: number } = {},
): CompanyOperation.AnnualFinancials[] => {
  if (!gaap) {
    return [];
  }
  const durations = Object.fromEntries(
    Object.entries(DURATION_CONCEPTS).map(([field, concepts]) => [
      field,
      byEnd(factsOf(gaap, concepts).filter(isAnnual)),
    ]),
  );
  const instants = Object.fromEntries(
    Object.entries(INSTANT_CONCEPTS).map(([field, concepts]) => [
      field,
      byEnd(factsOf(gaap, concepts).filter((fact) => !fact.start)),
    ]),
  );
  // Years are the periods the income statement reports; a fiscal year is named for the year it ends in.
  const ends = [...new Set([...(durations.revenue?.keys() ?? []), ...(durations.netIncome?.keys() ?? [])])]
    .sort()
    .slice(-years);
  return ends.map((end) => {
    const value = (series: Map<string, number> | undefined) => series?.get(end);
    const operatingCashFlow = value(durations.operatingCashFlow);
    const capex = value(durations.capex);
    return {
      fiscalYear: Number(end.slice(0, 4)),
      end,
      revenue: value(durations.revenue),
      grossProfit: value(durations.grossProfit),
      operatingIncome: value(durations.operatingIncome),
      netIncome: value(durations.netIncome),
      eps: value(durations.eps),
      operatingCashFlow,
      capex,
      freeCashFlow: operatingCashFlow !== undefined && capex !== undefined ? operatingCashFlow - capex : undefined,
      dividendsPaid: value(durations.dividendsPaid),
      dilutedShares: value(durations.dilutedShares),
      cash: value(instants.cash),
      longTermDebt: value(instants.longTermDebt),
      equity: value(instants.equity),
      assets: value(instants.assets),
      liabilities: value(instants.liabilities),
    };
  });
};

/** Compound annual growth between the first and last of `values`, over `periods` years. */
export const cagr = (first: number | undefined, last: number | undefined, periods: number): number | undefined =>
  first !== undefined && last !== undefined && first > 0 && last > 0 && periods > 0
    ? (last / first) ** (1 / periods) - 1
    : undefined;
