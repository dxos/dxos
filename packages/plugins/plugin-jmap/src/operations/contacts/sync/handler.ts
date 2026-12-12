//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';

import * as Operation from '@dxos/compute/Operation';
import * as Binding from '@dxos/plugin-connector/Binding';

import { JmapContactsApi, JmapCredentials } from '#services';
import { JmapOperation } from '#types';

import { syncAddressBook } from './sync.ts';

const handler = JmapOperation.JmapContactsSync.pipe(
  Operation.withHandler(({ connection, priority }) =>
    Binding.syncAll({
      connection,
      priority,
      sync: (binding) =>
        syncAddressBook(binding).pipe(
          Effect.provide(
            JmapContactsApi.Live.pipe(
              Layer.provide(FetchHttpClient.layer),
              Layer.provide(JmapCredentials.fromAccessToken(binding.spec.source)),
            ),
          ),
          Effect.withSpan('jmap-contacts-sync'),
        ),
    }).pipe(
      Effect.map(({ outputs }) => ({
        upserted: outputs.reduce((total, output) => total + output.upserted, 0),
      })),
    ),
  ),
  Operation.opaqueHandler,
);

export default handler;
