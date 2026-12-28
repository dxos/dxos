//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import type * as Scope from 'effect/Scope';
import type * as SqlError from 'effect/sql/SqlError';

import { type EchoDatabase } from '@dxos/echo-client';
import { type SourceAdapter } from '@dxos/echo-orm';
import { type OpenAlexSize, Work, openAlexMount } from '@dxos/echo-orm/testing';
import { type SpaceId } from '@dxos/keys';
import { Organization, Person } from '@dxos/types';

import {
  type InvalidMountError,
  type MountedProjection,
  type Projection,
  makeProjection,
  mountProjection,
} from '../../orm/index.ts';
import { type OpenAlexConnection, openAlex } from '../index.ts';

/** The types OpenAlex is mapped onto, which the client of a story that mounts it must know. */
export const openAlexTypes = [Organization.Organization, Person.Person, Work];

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

type MountError = InvalidMountError | SourceAdapter.SourceError | SqlError.SqlError;

export type OpenAlexMounted = {
  spaceId: SpaceId;
  /** Looks up the names a search holds. */
  projection: Projection;
  /** Reads the space, mapped rows and its own objects alike. */
  mounted: MountedProjection;
};

/** Mounts OpenAlex into a space for as long as the scope is open: institutions, authors and works become its objects. */
export const mountOpenAlex = ({
  db,
  fixture,
  key,
}: MountOpenAlexOptions): Effect.Effect<OpenAlexMounted, MountError, Scope.Scope> =>
  openAlex(fixture, key).pipe(Effect.flatMap((connection) => mountConnection(db, connection)));

/** Mounts the OpenAlex that a connection reaches. */
export const mountConnection = (
  db: EchoDatabase,
  { adapters, ids }: OpenAlexConnection,
): Effect.Effect<OpenAlexMounted, MountError, Scope.Scope> =>
  Effect.gen(function* () {
    const { spaceId } = db;
    const projection = yield* makeProjection({
      mounts: [openAlexMount],
      adapters,
      ids,
      refResolver: db.graph.createRefResolver({ context: { space: spaceId } }),
      spaceId,
    });
    return { spaceId, projection, mounted: yield* mountProjection(db, projection) };
  });
