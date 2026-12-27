//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Finance from '@dxos/plugin-finance/Finance';
import * as Research from '@dxos/plugin-finance/Research';

import { dailyBars } from './daily-bars.ts';

/** Daily bars of every known listing, for the research pipeline's `prices` group. */
export const YahooResearchSource: Research.Source = {
  group: 'prices',
  ingest: Effect.fn('YahooResearchSource.ingest')(function* ({ run }: Research.IngestContext) {
    for (const { ticker } of Research.TICKERS) {
      yield* run('prices', `${ticker} daily`, Finance.Observation, dailyBars(ticker));
      yield* Effect.sleep('300 millis');
    }
  }),
};
