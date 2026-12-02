//
// Copyright 2026 DXOS.org
//

import { BaseError } from '@dxos/errors';

const EDGAR_FETCH_MESSAGE = 'Failed to fetch fundamentals from SEC EDGAR.' as const;

const EDGAR_TICKER_MESSAGE = 'Ticker was not found in the SEC EDGAR company directory.' as const;

const INSTRUMENT_SYMBOL_MESSAGE = 'Instrument is missing a primary symbol.' as const;

/** A SEC EDGAR request failed. */
export class EdgarFetchError extends BaseError.extend('EdgarFetchError', EDGAR_FETCH_MESSAGE) {
  constructor(cause: unknown) {
    super({ message: cause instanceof Error ? cause.message : String(cause), cause });
  }
}

/** A ticker could not be resolved to a SEC CIK. */
export class EdgarTickerNotFoundError extends BaseError.extend('EdgarTickerNotFoundError', EDGAR_TICKER_MESSAGE) {
  constructor(ticker: string) {
    super({ message: `Ticker "${ticker}" was not found in SEC EDGAR.` });
  }
}

/** An Instrument object has no symbol to query. */
export class InstrumentMissingSymbolError extends BaseError.extend(
  'InstrumentMissingSymbolError',
  INSTRUMENT_SYMBOL_MESSAGE,
) {}
