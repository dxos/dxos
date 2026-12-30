//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as OrmCapabilities from '@dxos/plugin-orm/OrmCapabilities';

import { type GitHubCapabilities } from '#types';

import * as GitHubMount from '../mount/GitHubMount.ts';

/**
 * Describes GitHub to plugin-orm, which mounts it into each space that holds a connection of the person's own
 * connector; the App connector's token is held by EDGE, which plugin-orm cannot ask for it.
 */
export default Capability.makeModule(({ fetch }: GitHubCapabilities.PluginOptions = {}) =>
  Effect.succeed([
    Capability.contribute(OrmCapabilities.Source, {
      id: GitHubMount.CONNECTOR_ID,
      name: 'GitHub',
      connectorId: GitHubMount.CONNECTOR_ID,
      types: GitHubMount.types,
      attach: (db, options) =>
        GitHubMount.attach(db, { fetch, ...options }).pipe(
          Effect.map(({ mounted }) => ({ complete: mounted.complete })),
        ),
    }),
  ]),
);
