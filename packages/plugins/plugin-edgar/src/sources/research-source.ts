//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Obj } from '@dxos/echo';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as Research from '@dxos/plugin-finance/Research';

import { FILERS, companyReports, insiderTrades, latestHoldings, loadCiks } from './edgar.ts';

/** Company filings, Form 4 insider trades and 13F holdings, for the research pipeline's `edgar` group. */
export const EdgarResearchSource: Research.ResearchSource = {
  group: 'edgar',
  ingest: ({ since, run, report, stored }) =>
    Effect.gen(function* () {
      const ciks = yield* loadCiks().pipe(Effect.result);
      if (ciks._tag === 'Failure') {
        report({
          feed: 'sec-filings',
          source: 'company_tickers.json',
          fetched: 0,
          added: 0,
          error: ciks.failure.message,
        });
        return;
      }
      // A stored Form 4 keeps its transactions under `<accession>#<n>`; its documents need no second fetch.
      const storedTrades = new Set(
        (yield* stored('sec-insider-trades')).flatMap((item) =>
          Obj.getMeta(item).keys.map(({ id }) => id.replace(/#\d+$/, '')),
        ),
      );
      for (const { ticker } of Research.TICKERS) {
        const cik = ciks.success.get(ticker);
        if (!cik) {
          report({ feed: 'sec-filings', source: ticker, fetched: 0, added: 0, error: 'no CIK' });
          continue;
        }
        yield* run(
          'sec-filings',
          `${ticker} 8-K/10-Q/10-K/S-1`,
          Finance.Observation,
          companyReports(cik, ticker, since),
        );
        yield* run(
          'sec-insider-trades',
          `${ticker} Form 4`,
          Finance.Observation,
          insiderTrades(cik, since, (accession) => storedTrades.has(accession)),
        );
      }
      for (const filer of FILERS) {
        yield* run('sec-13f', `${filer.name} 13F`, Finance.Observation, latestHoldings(filer));
      }
    }),
};
