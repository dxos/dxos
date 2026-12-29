//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as OrmCapabilities from '@dxos/plugin-orm/OrmCapabilities';

import { type OpenAlexCapabilities, OpenAlexConnection } from '#types';

import * as OpenAlexMount from '../mount/OpenAlexMount.ts';

/** Describes OpenAlex to plugin-orm, which mounts it into each space that holds an OpenAlex connection. */
export default Capability.makeModule(({ fetch }: OpenAlexCapabilities.PluginOptions = {}) =>
  Effect.succeed([
    Capability.contribute(OrmCapabilities.Source, {
      id: OpenAlexConnection.CONNECTOR_ID,
      name: 'OpenAlex',
      connectorId: OpenAlexConnection.CONNECTOR_ID,
      types: OpenAlexMount.types,
      attach: (db, options) =>
        OpenAlexMount.attach(db, { fetch, ...options }).pipe(
          Effect.map(({ mounted }) => ({ complete: mounted.complete })),
        ),
    }),
  ]),
);
