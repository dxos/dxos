//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';

import { Jmap } from '#apis';
import { JmapCalendarApi, JmapContactsApi, JmapCredentials } from '#services';

/**
 * Live calendar and contacts discovery against a real account (Fastmail by default). Gated on
 * `FASTMAIL_API_TOKEN`, like the mail `sync-e2e.test.ts`. To run:
 *
 *   set -a; source .secrets/fastmail.env; set +a   # FASTMAIL_EMAIL, FASTMAIL_API_TOKEN, FASTMAIL_APP_PASSWORD
 *   pnpm --filter @dxos/plugin-jmap exec vitest run --project=node sync-e2e
 */
const HOST = process.env.JMAP_HOST ?? 'api.fastmail.com';
const TOKEN = process.env.FASTMAIL_API_TOKEN;

const credentials = JmapCredentials.fromValues({
  host: HOST,
  account: process.env.FASTMAIL_EMAIL,
  token: TOKEN ?? '',
  appPassword: process.env.FASTMAIL_APP_PASSWORD,
});

describe.runIf(TOKEN)('JMAP calendars and contacts live', { timeout: 60_000 }, () => {
  it.effect(
    'lists calendars and the next month of events over the protocol the account offers',
    Effect.fnUntraced(
      function* ({ expect }) {
        const api = yield* JmapCalendarApi;
        const calendars = yield* api.listCalendars;
        const first = calendars[0];
        const now = Date.now();
        const listing = first
          ? yield* api.listEvents(first.id, {
              start: new Date(now).toISOString(),
              end: new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString(),
            })
          : undefined;
        console.log(
          `calendars over ${api.protocol}: ${calendars.length}; events in the next month of the first: ${listing?.events.length ?? 0}`,
        );
        expect(Array.isArray(calendars)).toBe(true);
      },
      Effect.provide(JmapCalendarApi.Live.pipe(Layer.provide(FetchHttpClient.layer), Layer.provide(credentials))),
    ),
  );

  it.effect(
    'lists address books when the token grants contacts',
    Effect.fnUntraced(
      function* ({ expect }) {
        const api = yield* JmapContactsApi;
        const session = yield* api.getSession;
        const accountId = Jmap.accountFor(session, Jmap.CONTACTS_CAPABILITY);
        if (!accountId) {
          console.log('token does not grant contacts; skipping');
          return;
        }
        const { list } = yield* api.addressBookGet({ apiUrl: session.apiUrl, accountId });
        console.log(`address books: ${list.length}`);
        expect(Array.isArray(list)).toBe(true);
      },
      Effect.provide(JmapContactsApi.Live.pipe(Layer.provide(FetchHttpClient.layer), Layer.provide(credentials))),
    ),
  );
});
