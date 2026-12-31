//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type AccessModel, buildAccess } from '../access.ts';
import { makeHandlers } from '../handlers.ts';
import { makeWorkspace } from '../workspace.ts';
import { CREDENTIALS } from './credentials.ts';
import { haloOf } from './halo.ts';
import { OPERATIONS, SERVICES } from './operations.ts';
import { SOURCES, type WorkspaceFiles } from './snapshot.ts';
import { sourcesOf, tableReader } from './sources.ts';
import { FACETS, TYPES } from './types.ts';

/** The operations people may choose from, which are the same whatever the snapshot holds. */
export const DXOS_OPERATIONS = makeHandlers({ operations: OPERATIONS });

/** The DXOS workspace at the time of a snapshot, and who may do what in it. */
export const makeDxos = ({ snapshot, links, members }: WorkspaceFiles): Effect.Effect<AccessModel> =>
  makeWorkspace({
    name: 'DXOS',
    icon: 'ph--graph--regular',
    today: snapshot.taken,
    types: TYPES,
    facets: FACETS,
    services: SERVICES,
    sources: sourcesOf(snapshot, links),
    halo: (objects) => haloOf({ objects, members, teams: tableReader(snapshot)(SOURCES.linear, 'teams') }),
    credentials: CREDENTIALS,
    operations: OPERATIONS,
    accepted: 'Permitted. This demo does not send it.',
  }).pipe(Effect.flatMap(buildAccess));
