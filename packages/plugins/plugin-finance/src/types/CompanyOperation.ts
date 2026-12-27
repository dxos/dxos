//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { Database, DXN, Ref } from '@dxos/echo';

import * as Finance from './Finance.ts';

/** One fiscal year of a company's reported figures, in its reporting currency. */
export const AnnualFinancials = Schema.Struct({
  /** The fiscal year: the year its period ends in. */
  fiscalYear: Schema.Number,
  /** The period's end date (ISO). */
  end: Schema.String,
  revenue: Schema.optional(Schema.Number),
  grossProfit: Schema.optional(Schema.Number),
  operatingIncome: Schema.optional(Schema.Number),
  netIncome: Schema.optional(Schema.Number),
  eps: Schema.optional(Schema.Number),
  operatingCashFlow: Schema.optional(Schema.Number),
  capex: Schema.optional(Schema.Number),
  freeCashFlow: Schema.optional(Schema.Number),
  dividendsPaid: Schema.optional(Schema.Number),
  dilutedShares: Schema.optional(Schema.Number),
  cash: Schema.optional(Schema.Number),
  longTermDebt: Schema.optional(Schema.Number),
  equity: Schema.optional(Schema.Number),
  assets: Schema.optional(Schema.Number),
  liabilities: Schema.optional(Schema.Number),
});
export type AnnualFinancials = Schema.Schema.Type<typeof AnnualFinancials>;

/** A company's reported financials over its recent fiscal years. */
export const CompanyFinancials = Schema.Struct({
  /** The filer's registered name. */
  name: Schema.optional(Schema.String),
  currency: Schema.String,
  /** Shares outstanding on the latest cover page. */
  sharesOutstanding: Schema.optional(Schema.Number),
  /** Oldest first. */
  years: Schema.Array(AnnualFinancials),
  /** Where the figures come from, e.g. `SEC EDGAR company facts`. */
  source: Schema.String,
});
export type CompanyFinancials = Schema.Schema.Type<typeof CompanyFinancials>;

/** One close of a listing. */
export const PricePoint = Schema.Struct({ date: Schema.String, close: Schema.Number });
export type PricePoint = Schema.Schema.Type<typeof PricePoint>;

export const PriceRange = Schema.Literals(['1y', '5y', '10y', 'max']);
export type PriceRange = Schema.Schema.Type<typeof PriceRange>;

/**
 * An instrument's annual financial statements. Contributed by a data-source plugin (plugin-edgar for SEC filers);
 * without one the operation has no handler and the company panel says so.
 */
export const GetCompanyFinancials = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.finance.getCompanyFinancials'),
    name: 'Get company financials',
    description:
      "Fetch a company's annual income statement, cash flow and balance sheet figures for its recent fiscal years.",
    icon: 'ph--table--regular',
  },
  input: Schema.Struct({
    instrument: Ref.Ref(Finance.Instrument),
    years: Schema.optional(Schema.Number).annotate({ description: 'Fiscal years to return (default 10).' }),
  }),
  output: CompanyFinancials,
  services: [Database.Service],
});

/** A listing's closes, oldest first, with the currency they are quoted in and the source that answered. */
export const PriceHistory = Schema.Struct({
  currency: Schema.optional(Schema.String),
  prices: Schema.Array(PricePoint),
  source: Schema.String,
});
export type PriceHistory = Schema.Schema.Type<typeof PriceHistory>;

/**
 * A listing's closing prices: over a range (daily for a year, weekly beyond), or daily from a day on. The listing is an
 * instrument or a bare provider symbol (an FX pair such as `PLNUSD=X`). Answered by whichever `PriceSource` service
 * quotes the listing's asset class; a market-data plugin (plugin-yahoo) provides one.
 */
export const GetPriceHistory = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.finance.getPriceHistory'),
    name: 'Get price history',
    description:
      "Fetch an instrument's or a symbol's closing prices over a range (1y daily; 5y, 10y and max weekly), or daily since a day.",
    icon: 'ph--chart-line--regular',
  },
  input: Schema.Struct({
    instrument: Schema.optional(Ref.Ref(Finance.Instrument)),
    symbol: Schema.optional(Schema.String).annotate({
      description: "The provider's symbol (an FX pair such as PLNUSD=X); used instead of the instrument's.",
    }),
    range: Schema.optional(PriceRange),
    since: Schema.optional(Schema.String).annotate({
      description: 'ISO day: daily closes from this day to today, instead of a range.',
    }),
  }),
  output: PriceHistory,
  services: [Database.Service, ServiceBroker.ServiceBroker],
});
