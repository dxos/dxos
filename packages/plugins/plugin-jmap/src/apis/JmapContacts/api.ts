//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { CONTACTS_CAPABILITIES, getMethodResponse, jmapRequest } from '../Jmap/api.ts';
import { ChangesResult, QueryResult } from '../Jmap/types.ts';
import { AddressBookGetResult, ContactCardGetResult } from './types.ts';

/** The session `apiUrl` and the account that holds the contacts capability. */
export type Target = {
  readonly apiUrl: string;
  readonly accountId: string;
};

/** Lists every address book in the account (RFC 9610 §2.1). */
export const addressBookGet = Effect.fn('addressBookGet')(function* (target: Target) {
  const response = yield* jmapRequest(target.apiUrl, {
    using: CONTACTS_CAPABILITIES,
    methodCalls: [['AddressBook/get', { accountId: target.accountId, ids: null }, '0']],
  });
  return yield* getMethodResponse(response, '0', AddressBookGetResult);
});

/** Queries card ids, optionally scoped to an address book (RFC 9610 §3.4). */
export const contactCardQuery = Effect.fn('contactCardQuery')(function* (
  target: Target,
  options: { addressBookId?: string; position?: number; limit?: number } = {},
) {
  const args: Record<string, unknown> = { accountId: target.accountId };
  if (options.addressBookId !== undefined) {
    args.filter = { inAddressBook: options.addressBookId };
  }
  if (options.position !== undefined) {
    args.position = options.position;
  }
  if (options.limit !== undefined) {
    args.limit = options.limit;
  }
  const response = yield* jmapRequest(target.apiUrl, {
    using: CONTACTS_CAPABILITIES,
    methodCalls: [['ContactCard/query', args, '0']],
  });
  return yield* getMethodResponse(response, '0', QueryResult);
});

/**
 * Fetches cards by id (RFC 9610 §3.1). An empty `ids` list fetches nothing but still returns the
 * current `state` — the token a later {@link contactCardChanges} resumes from.
 */
export const contactCardGet = Effect.fn('contactCardGet')(function* (target: Target, ids: readonly string[]) {
  const response = yield* jmapRequest(target.apiUrl, {
    using: CONTACTS_CAPABILITIES,
    methodCalls: [['ContactCard/get', { accountId: target.accountId, ids }, '0']],
  });
  return yield* getMethodResponse(response, '0', ContactCardGetResult);
});

/**
 * Account-wide card delta since `sinceState` (RFC 9610 §3.2). A server past its retention window
 * answers `cannotCalculateChanges`, surfaced as a `JmapApiError` with that `type`.
 */
export const contactCardChanges = Effect.fn('contactCardChanges')(function* (
  target: Target,
  sinceState: string,
  maxChanges?: number,
) {
  const args: Record<string, unknown> = { accountId: target.accountId, sinceState };
  if (maxChanges !== undefined) {
    args.maxChanges = maxChanges;
  }
  const response = yield* jmapRequest(target.apiUrl, {
    using: CONTACTS_CAPABILITIES,
    methodCalls: [['ContactCard/changes', args, '0']],
  });
  return yield* getMethodResponse(response, '0', ChangesResult);
});
