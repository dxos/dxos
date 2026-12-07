//
// Copyright 2026 DXOS.org
//

import { BaseError } from '@dxos/errors';

/** An address the account was given is not an Ethereum address. */
export class EthereumAddressError extends BaseError.extend('EthereumAddressError', 'Not an Ethereum address.') {}

/** The explorer's request quota is spent; a key raises it, and waiting resets it. */
export class EthereumRateLimitError extends BaseError.extend(
  'EthereumRateLimitError',
  'The block explorer rate limit is reached. Add an "Ethereum block explorer" connection with an API key, or sync again in an hour.',
) {}

/** The explorer API failed, or answered with something unreadable, after retries. */
export class EthereumSyncError extends BaseError.extend('EthereumSyncError', 'Failed to read the Ethereum chain.') {}
