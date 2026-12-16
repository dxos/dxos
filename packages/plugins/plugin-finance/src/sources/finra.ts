//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Finance } from '#types';

import { TICKERS, canonicalTicker } from '../pipeline/tickers.ts';
import { type SourceError, getText, isNotFound } from './http.ts';

/** The foreign-key source of FINRA's daily short-sale volume files. */
export const FINRA_SOURCE = 'cdn.finra.org';

const KNOWN = new Set(TICKERS.map(({ ticker }) => ticker));

/**
 * One day's FINRA consolidated short-sale volume file (`Date|Symbol|ShortVolume|ShortExemptVolume|TotalVolume|Market`),
 * kept for the known listings.
 */
export const parseShortVolume = (text: string, tickers: ReadonlySet<string> = KNOWN): Finance.Observation[] =>
  text.split('\n').flatMap((line) => {
    const [day, rawSymbol, short, exempt, total] = line.trim().split('|');
    if (!day || !/^\d{8}$/.test(day) || !rawSymbol) {
      return [];
    }
    const symbol = canonicalTicker(rawSymbol);
    const shortVolume = Number(short);
    const totalVolume = Number(total);
    if (!tickers.has(symbol) || !Number.isFinite(shortVolume) || !Number.isFinite(totalVolume) || totalVolume <= 0) {
      return [];
    }
    const date = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`;
    return [
      Finance.makeObservation({
        key: { source: FINRA_SOURCE, id: `${symbol}@${date}` },
        kind: 'short-volume',
        symbol,
        date,
        values: {
          shortVolume: Math.round(shortVolume),
          shortExemptVolume: Math.round(Number(exempt) || 0),
          totalVolume: Math.round(totalVolume),
          shortRatio: Math.round((shortVolume / totalVolume) * 1000) / 1000,
        },
      }),
    ];
  });

/** The short-volume rows of one day (ISO), or none when FINRA has no file for it (weekends, holidays). */
export const shortVolume = (date: string): Effect.Effect<Finance.Observation[], SourceError> =>
  getText(`https://cdn.finra.org/equity/regsho/daily/CNMSshvol${date.replace(/-/g, '')}.txt`).pipe(
    Effect.map((text) => parseShortVolume(text)),
    Effect.catchIf(isNotFound, () => Effect.succeed([])),
  );
