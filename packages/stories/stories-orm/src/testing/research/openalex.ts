//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import type * as Scope from 'effect/Scope';

import { type EchoDatabase } from '@dxos/echo-client';
import { type OpenAlexSize } from '@dxos/echo-orm/testing';
import { type SpaceId } from '@dxos/keys';
import * as OpenAlexMount from '@dxos/plugin-openalex/OpenAlexMount';

import { openAlex } from '../index.ts';

/** Rows of the service in the page: enough that a name or a word stands for several of them. */
export const OPENALEX_FIXTURE: OpenAlexSize = { institutions: 33, authors: 330, works: 1_000 };

export type MountOpenAlexOptions = {
  /** The database of the space the rows appear in. */
  db: EchoDatabase;
  /** The rows of a service in the page; the public service answers when absent. */
  fixture?: OpenAlexSize;
  /** An API key for the public service. */
  key?: string;
};

export type OpenAlexMounted = OpenAlexMount.Attached & { spaceId: SpaceId };

/** Mounts OpenAlex into a space for as long as the scope is open: institutions, authors and works become its objects. */
export const mountOpenAlex = ({
  db,
  fixture,
  key,
}: MountOpenAlexOptions): Effect.Effect<OpenAlexMounted, OpenAlexMount.AttachError, Scope.Scope> =>
  openAlex(fixture, key).pipe(Effect.flatMap((connection) => mountConnection(db, connection)));

/** Mounts the OpenAlex that a connection reaches. */
export const mountConnection = (
  db: EchoDatabase,
  connection: OpenAlexMount.Connection,
): Effect.Effect<OpenAlexMounted, OpenAlexMount.AttachError, Scope.Scope> =>
  OpenAlexMount.attachConnection(db, connection).pipe(Effect.map((attached) => ({ spaceId: db.spaceId, ...attached })));
