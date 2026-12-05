//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Finance from '@dxos/plugin-finance/Finance';
import * as Research from '@dxos/plugin-finance/Research';

import { Chart, chartUrl, yahooTicker } from '../services/yahoo-chart.ts';

/** The foreign-key source of daily bars (Yahoo Finance's keyless chart endpoint; Stooq now demands a JS challenge). */
export const PRICE_SOURCE = 'query1.finance.yahoo.com';

/** Without session metadata, a bar this recent may belong to a session still open. */
const PROVISIONAL_MS = 24 * 60 * 60 * 1000;

/**
 * Daily OHLCV bars from a chart response, with each bar's return on the previous close. Bars with no close (a halt)
 * are left out, and so is the bar of a session still open at `now` (epoch ms): its close is the last trade, and rows
 * are deduped on `ticker@date`, so storing it would keep the final close from ever replacing it. Without the
 * response's session metadata, any bar from the last 24 hours counts as open.
 */
export const parseChart = (ticker: string, json: string, now = Date.now()): Finance.Observation[] => {
  const decoded = Schema.decodeUnknownSync(Schema.fromJsonString(Chart))(json);
  const [result] = decoded.chart.result;
  if (!result) {
    return [];
  }
  const [quote] = result.indicators.quote;
  const session = result.meta?.currentTradingPeriod?.regular;
  const isOpen = (time: number) =>
    session !== undefined ? time >= session.start && now < session.end * 1000 : now - time * 1000 < PROVISIONAL_MS;
  const observations: Finance.Observation[] = [];
  let previous: number | undefined;
  result.timestamp.forEach((time, index) => {
    const close = quote?.close[index];
    if (close == null || isOpen(time)) {
      return;
    }
    const date = new Date(time * 1000).toISOString().slice(0, 10);
    const price = (value: number | null | undefined) => (value == null ? undefined : Math.round(value * 100) / 100);
    const volume = quote.volume[index];
    const values = {
      close: Math.round(close * 100) / 100,
      open: price(quote.open[index]),
      high: price(quote.high[index]),
      low: price(quote.low[index]),
      volume: volume == null ? undefined : volume,
      changePercent: previous === undefined ? undefined : Math.round(((close - previous) / previous) * 10_000) / 100,
    };
    previous = close;
    observations.push(
      Finance.makeObservation({
        key: { source: PRICE_SOURCE, id: `${ticker}@${date}` },
        kind: 'price',
        symbol: ticker,
        date,
        values,
      }),
    );
  });
  return observations;
};

/** A ticker's daily bars over `range` (`3mo`). */
export const dailyBars = (ticker: string, range = '3mo'): Effect.Effect<Finance.Observation[], Research.SourceError> =>
  Research.getText(chartUrl(yahooTicker({ symbol: ticker }), range, '1d')).pipe(
    Effect.flatMap((json) =>
      Effect.try({
        try: () => parseChart(ticker, json),
        catch: (cause) => new Research.SourceError({ message: `Unrecognized chart for ${ticker}`, cause }),
      }),
    ),
  );
