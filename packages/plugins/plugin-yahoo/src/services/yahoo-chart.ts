//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import type * as Operation from '@dxos/compute/Operation';
import { proxyFetchLegacy } from '@dxos/edge-client';
import type * as CompanyOperation from '@dxos/plugin-finance/CompanyOperation';

import { BROWSER_USER_AGENT } from '../constants.ts';
import { YahooFetchError } from '../errors.ts';

const Nullable = Schema.Array(Schema.NullOr(Schema.Number));

/** The parts of a Yahoo Finance chart response (`/v8/finance/chart/<symbol>`) that are read. */
export const Chart = Schema.Struct({
  chart: Schema.Struct({
    result: Schema.Array(
      Schema.Struct({
        meta: Schema.Struct({
          currency: Schema.optional(Schema.String),
          currentTradingPeriod: Schema.Struct({
            regular: Schema.Struct({ start: Schema.Number, end: Schema.Number }),
          }).pipe(Schema.optional),
        }).pipe(Schema.optional),
        timestamp: Schema.Array(Schema.Number),
        indicators: Schema.Struct({
          quote: Schema.Array(
            Schema.Struct({ open: Nullable, high: Nullable, low: Nullable, close: Nullable, volume: Nullable }),
          ),
        }),
      }),
    ),
  }),
});
export type Chart = Schema.Schema.Type<typeof Chart>;

/** The chart endpoint for a ticker; Yahoo writes a share-class suffix with a dash (`BRK-B`). */
export const chartUrl = (ticker: string, range: string, interval: string): string =>
  `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker.replace('.', '-'))}?range=${range}&interval=${interval}`;

/** The chart endpoint for a ticker's daily bars from an ISO day to `now` (epoch ms). */
export const dailyChartUrl = (ticker: string, since: string, now: number): string =>
  `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker.replace('.', '-'))}?period1=${Math.floor(Date.parse(`${since}T00:00:00Z`) / 1000)}&period2=${Math.floor(now / 1000)}&interval=1d`;

/** Bars per range: daily for a year, weekly to ten years, monthly beyond, so every range stays a few hundred points. */
export const RANGE_INTERVALS: Record<CompanyOperation.PriceRange, { range: string; interval: string }> = {
  '1y': { range: '1y', interval: '1d' },
  '5y': { range: '5y', interval: '1wk' },
  '10y': { range: '10y', interval: '1wk' },
  'max': { range: 'max', interval: '1mo' },
};

/** What `CompanyOperation.GetPriceHistory` returns. */
export type PriceHistory = Operation.Definition.Output<typeof CompanyOperation.GetPriceHistory>;

/** The source a price history names. */
export const PRICE_HISTORY_SOURCE = 'Yahoo Finance';

/**
 * Closing prices from a chart response, oldest first; bars with no close (a halt) are left out. Closes keep eight
 * significant digits, since an FX rate such as PLNUSD (0.27…) needs more than two decimals.
 */
export const parsePriceHistory = (json: string): PriceHistory => {
  const decoded = Schema.decodeUnknownSync(Schema.fromJsonString(Chart))(json);
  const [result] = decoded.chart.result;
  const closes = result?.indicators.quote[0]?.close ?? [];
  const prices = (result?.timestamp ?? []).flatMap((time, index) => {
    const close = closes[index];
    return close == null
      ? []
      : [{ date: new Date(time * 1000).toISOString().slice(0, 10), close: Number(close.toPrecision(8)) }];
  });
  const currency = result?.meta?.currency;
  return { ...(currency ? { currency } : {}), prices, source: PRICE_HISTORY_SOURCE };
};

export type FetchPriceHistoryOptions = {
  ticker: string;
  range?: CompanyOperation.PriceRange;
  /** ISO day: daily closes from it to now, instead of `range`. */
  since?: string;
  now?: number;
  fetchImpl?: (url: URL, init: RequestInit) => Promise<Response>;
};

/** Fetches a ticker's closing prices through the EDGE CORS proxy, since Yahoo sends no CORS headers. */
export const fetchPriceHistory = async ({
  ticker,
  range = '1y',
  since,
  now = Date.now(),
  fetchImpl = proxyFetchLegacy,
}: FetchPriceHistoryOptions): Promise<PriceHistory> => {
  const { range: yahooRange, interval } = RANGE_INTERVALS[range];
  const url = since !== undefined ? dailyChartUrl(ticker, since, now) : chartUrl(ticker, yahooRange, interval);
  const response = await fetchImpl(new URL(url), {
    headers: { 'User-Agent': BROWSER_USER_AGENT, 'Accept': 'application/json' },
  });
  if (!response.ok) {
    throw new YahooFetchError(`Yahoo Finance chart request for ${ticker} failed (${response.status}).`);
  }
  return parsePriceHistory(await response.text());
};
