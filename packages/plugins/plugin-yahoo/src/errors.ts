//
// Copyright 2026 DXOS.org
//

import { BaseError } from '@dxos/errors';

/** A Yahoo Finance request failed. */
export class YahooFetchError extends BaseError.extend('YahooFetchError', 'Failed to fetch prices from Yahoo Finance.') {
  constructor(cause: unknown) {
    super({ message: cause instanceof Error ? cause.message : String(cause), cause });
  }
}

/** An Instrument object has no symbol to query. */
export class InstrumentMissingSymbolError extends BaseError.extend(
  'InstrumentMissingSymbolError',
  'Instrument is missing a primary symbol.',
) {}
