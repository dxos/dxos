//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';

import { JmapCalendarApi, JmapCredentials } from '#services';
import { JmapOperation } from '#types';

import { databaseOf } from '../../database-of.ts';

/** Lists the account's calendars over whichever protocol serves them, as sync targets. */
const handler: Operation.WithHandler<typeof JmapOperation.GetJmapCalendars> = JmapOperation.GetJmapCalendars.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ connection }) {
      const db = yield* databaseOf(connection);
      return yield* Effect.gen(function* () {
        const api = yield* JmapCalendarApi;
        const calendars = yield* api.listCalendars;
        return {
          targets: calendars.map((calendar) => ({
            id: calendar.id,
            name: calendar.name,
            ...(calendar.description ? { description: calendar.description } : {}),
          })),
        };
      }).pipe(
        Effect.provide(
          JmapCalendarApi.Live.pipe(
            Layer.provide(FetchHttpClient.layer),
            Layer.provide(JmapCredentials.fromConnection(connection)),
            Layer.provide(Database.layer(db)),
          ),
        ),
      );
    }),
  ),
);

export default handler;
