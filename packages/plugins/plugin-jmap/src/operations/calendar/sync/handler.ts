//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';

import * as Operation from '@dxos/compute/Operation';
import { Ref } from '@dxos/echo';
import * as InboxResolver from '@dxos/extractor-lib';
import * as Binding from '@dxos/plugin-connector/Binding';

import { JmapCalendarApi, JmapCredentials } from '#services';
import { JmapOperation } from '#types';

import { syncCalendar } from './sync.ts';

const handler = JmapOperation.JmapCalendarSync.pipe(
  Operation.withHandler(({ connection, priority, syncBackDays, syncForwardDays }) =>
    Binding.syncAll({
      connection,
      priority,
      sync: (binding) =>
        // `syncCalendar` needs JmapCalendarApi + Resolver; `JmapCalendarApi.Live` picks JMAP or CalDAV
        // from the binding's credentials and session. The Database service comes from the fan-out.
        syncCalendar({ binding: Ref.make(binding), syncBackDays, syncForwardDays }).pipe(
          Effect.provide(
            Layer.mergeAll(
              JmapCalendarApi.Live.pipe(
                Layer.provide(FetchHttpClient.layer),
                Layer.provide(JmapCredentials.fromAccessToken(binding.spec.source)),
              ),
              InboxResolver.Live,
            ),
          ),
          Effect.withSpan('jmap-calendar-sync'),
        ),
    }).pipe(
      Effect.map(({ outputs }) => ({
        newEvents: outputs.reduce((total, output) => total + output.newEvents, 0),
      })),
    ),
  ),
  Operation.opaqueHandler,
);

export default handler;
