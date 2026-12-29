//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import type * as Scope from 'effect/Scope';
import * as SqlClient from 'effect/sql/SqlClient';
import type * as SqlError from 'effect/sql/SqlError';

import { Type } from '@dxos/echo';
import { type EchoDatabase } from '@dxos/echo-client';
import { HttpAdapter, type Mount, OpenAlex, Projection, ProjectionMount, type SourceAdapter } from '@dxos/echo-orm';
import { layerMemory } from '@dxos/sql-sqlite/Platform';
import { Employer, Organization, Person } from '@dxos/types';

import * as Publication from '../types/Publication.ts';

export const BASE_URL = 'https://api.openalex.org';

/** The types the catalog is mapped onto, which a database must know before the mount is attached. */
export const types: Type.AnyEntity[] = [
  Organization.Organization,
  Person.Person,
  Publication.Publication,
  Employer.Employer,
];

const mappedType = (type: Type.AnyEntity) => ({
  typename: Type.getTypename(type),
  version: Type.getVersion(type),
  writable: false,
});

const PREFIX = 'https://openalex.org/';

const idOf = (letter: string): Mount.IdStrategy => ({ kind: 'integer', columns: ['id'], strip: `${PREFIX}${letter}` });

const displayName = {
  column: 'display_name',
  filter: 'display_name',
  search: 'display_name.search',
  // Only a field OpenAlex does not stem takes a wildcard.
  prefix: 'display_name.search',
  sort: 'display_name',
} as const;

/** Maps institutions, authors and works onto organizations, people and works. */
export const mount: Mount.Mount = {
  name: 'openalex',
  source: 'openalex',
  tag: 3,
  types: [
    {
      ...mappedType(Organization.Organization),
      table: 'institutions',
      id: idOf('I'),
      fields: [
        { kind: 'column', field: 'name', ...displayName },
        { kind: 'column', field: 'website', column: 'homepage_url' },
      ],
    },
    {
      ...mappedType(Person.Person),
      table: 'authors',
      id: idOf('A'),
      fields: [
        { kind: 'column', field: 'fullName', ...displayName },
        {
          kind: 'ref',
          field: 'organization',
          columns: ['last_known_institutions.0.id'],
          target: Type.getTypename(Organization.Organization),
          filter: 'last_known_institutions.id',
        },
      ],
      // An author has several institutions, and a person one `organization`, so all of them are employers.
      relations: [
        {
          typename: Type.getTypename(Employer.Employer),
          version: Type.getVersion(Employer.Employer),
          columns: ['last_known_institutions.*.id'],
          target: Type.getTypename(Organization.Organization),
          filter: 'last_known_institutions.id',
        },
      ],
    },
    {
      ...mappedType(Publication.Publication),
      table: 'works',
      id: idOf('W'),
      fields: [
        { kind: 'column', field: 'title', column: 'title', search: 'title.search', sort: 'display_name' },
        {
          kind: 'column',
          field: 'year',
          column: 'publication_year',
          codec: 'number',
          filter: 'publication_year',
          sort: 'publication_year',
        },
        {
          kind: 'column',
          field: 'citations',
          column: 'cited_by_count',
          codec: 'number',
          filter: 'cited_by_count',
          sort: 'cited_by_count',
        },
        // `open_access.oa_url` may be a page about the work rather than its PDF.
        { kind: 'column', field: 'pdf', column: 'best_oa_location.pdf_url' },
        // The service holds a text as its words' positions, and sends it only for one work.
        {
          kind: 'column',
          field: 'abstract',
          column: 'abstract_inverted_index',
          codec: 'inverted-index',
          detail: true,
        },
        {
          kind: 'ref',
          field: 'authors',
          columns: ['authorships.*.author.id'],
          target: Type.getTypename(Person.Person),
          many: true,
          filter: 'author.id',
        },
      ],
    },
  ],
};

export type ConnectOptions = {
  /** Sent with every request, and kept out of every error. */
  key?: string;
  /** Answers the requests in place of the network. */
  fetch?: (request: Request) => Promise<Response>;
};

export type Connection = {
  /** By `Mount.source`. */
  adapters: Record<string, SourceAdapter.SourceAdapter>;
  /** Our own database, for the id store. */
  ids: SqlClient.SqlClient;
};

/** An empty database of our own, closed with the scope; row ids are derived, so nothing in it need outlast a session. */
const openIds: Effect.Effect<SqlClient.SqlClient, SqlError.SqlError, Scope.Scope> =
  // `fresh` keeps this from being the memoized client of another database.
  Layer.build(Layer.fresh(layerMemory)).pipe(
    Effect.map((context) => Context.get(context, SqlClient.SqlClient)),
    Effect.catchTag('ConfigError', Effect.die),
  );

/** Connects to the public OpenAlex, or to whatever answers `fetch`. */
export const connect = ({ key, fetch: answer }: ConnectOptions = {}): Effect.Effect<
  Connection,
  SqlError.SqlError,
  Scope.Scope
> =>
  Effect.gen(function* () {
    const adapter = HttpAdapter.make({
      baseUrl: BASE_URL,
      profile: OpenAlex.profile,
      // The lambda keeps the browser's `fetch` bound to the window.
      fetch: answer ?? ((request) => fetch(request)),
      ...(key ? { key } : {}),
    });
    return { adapters: { [mount.source]: adapter }, ids: yield* openIds };
  });

export type AttachError = Projection.InvalidMountError | SourceAdapter.SourceError | SqlError.SqlError;

export type Attached = {
  /** Reads the catalog alone. */
  projection: Projection.Projection;
  /** Reads the space, mapped rows and its own objects alike. */
  mounted: ProjectionMount.Mounted;
};

/**
 * Mounts a connection into a space for as long as the scope is open: institutions, authors and works are among the
 * objects `db.query` returns. The database must already know {@link types}.
 */
export const attachConnection = (
  db: EchoDatabase,
  { adapters, ids }: Connection,
): Effect.Effect<Attached, AttachError, Scope.Scope> =>
  Effect.gen(function* () {
    const { spaceId } = db;
    const projection = yield* Projection.make({
      mounts: [mount],
      adapters,
      ids,
      refResolver: db.graph.createRefResolver({ context: { space: spaceId } }),
      spaceId,
    });
    return { projection, mounted: yield* ProjectionMount.mount(db, projection) };
  });

/** Connects to OpenAlex and mounts it into a space for as long as the scope is open. */
export const attach = (db: EchoDatabase, options?: ConnectOptions): Effect.Effect<Attached, AttachError, Scope.Scope> =>
  connect(options).pipe(Effect.flatMap((connection) => attachConnection(db, connection)));
