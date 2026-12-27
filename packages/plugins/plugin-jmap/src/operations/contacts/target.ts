//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Jmap, type JmapContacts } from '#apis';
import { JmapContactsApi } from '#services';

import { JmapCapabilityMissingError } from '../../errors.ts';

/** The contacts account of the session, failing with a readable error when the token does not grant it. */
export const contactsTarget = Effect.gen(function* () {
  const api = yield* JmapContactsApi;
  const session = yield* api.getSession;
  const accountId = Jmap.accountFor(session, Jmap.CONTACTS_CAPABILITY);
  if (!accountId) {
    return yield* Effect.fail(new JmapCapabilityMissingError('contacts'));
  }
  return { apiUrl: session.apiUrl, accountId } satisfies JmapContacts.Target;
});
