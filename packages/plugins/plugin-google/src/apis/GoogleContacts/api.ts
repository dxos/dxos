//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

// eslint-disable-next-line unused-imports/no-unused-imports
import * as Credential from '@dxos/compute/Credential';

import { createUrl, makeGoogleApiRequest } from '../google-api.ts';
import { ContactGroupResponse, ListConnectionsResponse } from './types.ts';

/**
 * Google People API.
 * https://developers.google.com/people/api/rest/v1
 */
const API_URL = 'https://people.googleapis.com/v1';

/**
 * Fields to request for each person.
 * `resourceName` and `etag` are metadata returned automatically and must NOT appear here.
 */
const PERSON_FIELDS = 'names,emailAddresses,phoneNumbers,addresses,birthdays,biographies,photos,organizations,urls';

/**
 * Fetches a contact group by resource name, including member resource names.
 * https://developers.google.com/people/api/rest/v1/contactGroups/get
 */
export const getContactGroup = Effect.fn(function* (resourceName: string, maxMembers = 1000) {
  const url = createUrl([API_URL, resourceName], { maxMembers }).toString();
  const response = yield* makeGoogleApiRequest(url);
  return yield* Schema.decodeUnknownEffect(ContactGroupResponse)(response);
});

/**
 * Lists all connections (contacts) for the authenticated user with optional sync token.
 * https://developers.google.com/people/api/rest/v1/people.connections/list
 */
export const listConnections = Effect.fn(function* (opts: {
  pageToken?: string;
  syncToken?: string;
  requestSyncToken?: boolean;
}) {
  const url = createUrl([API_URL, 'people/me/connections'], {
    personFields: PERSON_FIELDS,
    pageSize: 1000,
    requestSyncToken: opts.requestSyncToken ? true : undefined,
    ...(opts.syncToken ? { syncToken: opts.syncToken } : {}),
    ...(opts.pageToken ? { pageToken: opts.pageToken } : {}),
  }).toString();
  const response = yield* makeGoogleApiRequest(url);
  return yield* Schema.decodeUnknownEffect(ListConnectionsResponse)(response);
});
