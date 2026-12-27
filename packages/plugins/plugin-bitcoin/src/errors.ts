//
// Copyright 2026 DXOS.org
//

import { BaseError } from '@dxos/errors';

/** An address the account was given is not a Bitcoin address. */
export class BitcoinAddressError extends BaseError.extend('BitcoinAddressError', 'Not a Bitcoin address.') {}

/** The Esplora API failed, or answered with something unreadable, after retries. */
export class BitcoinSyncError extends BaseError.extend('BitcoinSyncError', 'Failed to read the Bitcoin chain.') {}
