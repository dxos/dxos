//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';

import { JmapContactsApi, JmapCredentials } from '#services';
import { JmapOperation } from '#types';

import { databaseOf } from '../../database-of.ts';
import { contactsTarget } from '../target.ts';

/** Lists the account's address books as sync targets — the JMAP peer of Google's contact groups. */
const handler: Operation.WithHandler<typeof JmapOperation.GetJmapAddressBooks> = JmapOperation.GetJmapAddressBooks.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ connection }) {
      const db = yield* databaseOf(connection);
      return yield* Effect.gen(function* () {
        const api = yield* JmapContactsApi;
        const target = yield* contactsTarget;
        const { list } = yield* api.addressBookGet(target);
        return {
          targets: list.map((addressBook) => ({
            id: addressBook.id,
            name: addressBook.name ?? addressBook.id,
            ...(addressBook.description ? { description: addressBook.description } : {}),
          })),
        };
      }).pipe(
        Effect.provide(
          JmapContactsApi.Live.pipe(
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
