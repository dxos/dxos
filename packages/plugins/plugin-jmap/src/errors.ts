//
// Copyright 2026 DXOS.org
//

import { BaseError, type BaseErrorOptions } from '@dxos/errors';

/**
 * JMAP request failed: a non-2xx HTTP status, a JMAP problem-details body, or a method-level
 * `["error", { type, description }, id]` response. `status` carries the HTTP status (when the
 * failure is transport-level) and `type` the JMAP error type (when method-level) so callers can
 * recover with `Effect.catchTag` and distinguish auth (401) from other failures.
 */
export class JmapApiError extends BaseError.extend('JmapApiError', 'JMAP API request failed.') {
  constructor(
    public readonly status: number | undefined,
    public readonly detail: string,
    public readonly type?: string,
    options?: BaseErrorOptions,
  ) {
    super({ ...options, context: { ...(options?.context ?? {}), status, detail, type } });
  }
}

/** JMAP send payload missing required fields (`to` or body text). */
export class JmapSendMessageInvalidError extends BaseError.extend(
  'JmapSendMessageInvalidError',
  'Missing "to" or content in message.',
) {}

/** No JMAP identity permits the connection account as a `from` address, so the email cannot be sent. */
export class JmapSendIdentityNotFoundError extends BaseError.extend(
  'JmapSendIdentityNotFoundError',
  'No JMAP identity matches the connection account.',
) {
  constructor(account: string | undefined, options?: Omit<BaseErrorOptions, 'context'>) {
    super({ context: { account }, ...options });
  }
}

/** A JMAP credential form was submitted with a field missing or empty. */
export class JmapCredentialInvalidError extends BaseError.extend(
  'JmapCredentialInvalidError',
  'JMAP credentials are incomplete.',
) {}

/**
 * The JMAP token does not grant a capability the operation needs (e.g. contacts), so the server's
 * session leaves it out. Fastmail scopes each API token; the fix is a token with that scope ticked.
 */
export class JmapCapabilityMissingError extends BaseError.extend(
  'JmapCapabilityMissingError',
  'The JMAP token does not grant this capability.',
) {
  constructor(
    public readonly capability: string,
    options?: Omit<BaseErrorOptions, 'context' | 'message'>,
  ) {
    super({
      ...options,
      message: `The JMAP server does not offer ${capability} for this token. Create an API token with access to it.`,
    });
  }
}

/**
 * The account offers no JMAP calendars, so calendars sync over CalDAV, which needs an app password
 * (the JMAP Bearer token is not accepted there).
 */
export class JmapAppPasswordRequiredError extends BaseError.extend(
  'JmapAppPasswordRequiredError',
  'This account syncs calendars over CalDAV, which needs an app password. Add one to the connection.',
) {}

/**
 * CalDAV request failed: a non-2xx HTTP status, an unreadable multistatus body, or a transport
 * failure. `status` carries the HTTP status so a 401 is recognised as an expired credential.
 */
export class CalDavApiError extends BaseError.extend('CalDavApiError', 'CalDAV request failed.') {
  constructor(
    public readonly status: number | undefined,
    public readonly detail: string,
    options?: BaseErrorOptions,
  ) {
    super({ ...options, context: { ...(options?.context ?? {}), status, detail } });
  }
}

/**
 * The server can no longer compute changes since the stored sync position (JMAP
 * `cannotCalculateChanges`, CalDAV `valid-sync-token`). The caller falls back to a full listing.
 */
export class JmapSyncTokenExpiredError extends BaseError.extend(
  'JmapSyncTokenExpiredError',
  'The stored sync position is no longer valid.',
) {}

/** A calendar target was materialized without a selected remote calendar. */
export class JmapCalendarTargetMissingError extends BaseError.extend(
  'JmapCalendarTargetMissingError',
  'Select a calendar to sync.',
) {}
