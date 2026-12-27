//
// Copyright 2026 DXOS.org
//

import { BaseError } from '@dxos/errors';

const CONNECTION_MESSAGE =
  'Interactive Brokers connection is missing the Flex token or query id. Reconnect under Settings → Connections.' as const;

const SYNC_MESSAGE = 'Failed to fetch the Interactive Brokers Flex report.' as const;

const IMPORT_MESSAGE = 'The imported file is not a valid Interactive Brokers Flex report.' as const;

const FORMAT_FIX = "Set the query's format to XML in Flex Queries → Delivery Configuration, then sync again." as const;

const FORMAT_MESSAGE = `This Flex query is configured to deliver CSV, not XML. ${FORMAT_FIX}` as const;

/** The IBKR credential is absent or missing its Flex token / query id. */
export class IbkrConnectionError extends BaseError.extend('IbkrConnectionError', CONNECTION_MESSAGE) {}

/**
 * A Flex Web Service fetch failed (network error, rate-limit lockout, or generation timeout).
 * The originating message is preserved so rate-limit guidance reaches the caller.
 */
export class IbkrSyncError extends BaseError.extend('IbkrSyncError', SYNC_MESSAGE) {
  constructor(cause: unknown) {
    super({ message: cause instanceof Error ? cause.message : String(cause), cause });
  }
}

/** An imported file is not a recognizable Flex Web Service report document. */
export class IbkrImportError extends BaseError.extend('IbkrImportError', IMPORT_MESSAGE) {}

/**
 * Flex delivered the statement, but not as XML: the query's delivery format is CSV or text. Distinct from
 * {@link IbkrSyncError} because the fetch worked and retrying cannot help — only reconfiguring the query does.
 */
export class IbkrUnexpectedFormatError extends BaseError.extend('IbkrUnexpectedFormatError', FORMAT_MESSAGE) {
  constructor({ delimited, snippet }: { delimited: boolean; snippet: string }) {
    super({
      context: { snippet },
      ...(delimited
        ? {}
        : { message: `IBKR delivered the Flex statement in a format other than XML: ${snippet} ${FORMAT_FIX}` }),
    });
  }
}
