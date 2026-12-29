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
import { GitHub, HttpAdapter, type Mount, Projection, ProjectionMount, type SourceAdapter } from '@dxos/echo-orm';
import { isManagedAccessToken } from '@dxos/protocols';
import { layerMemory } from '@dxos/sql-sqlite/Platform';
import { Issue, Organization, Person, PullRequest, Repo } from '@dxos/types';

import { GITHUB_API_BASE, GITHUB_PROVIDER_ID } from '../constants.ts';
import { GitHubMountTokenError } from '../errors.ts';
import * as Authorship from '../types/Authorship.ts';

/** The connector whose connection mounts GitHub: the person's own, whose token the connection stores. */
export const CONNECTOR_ID = GITHUB_PROVIDER_ID;

/** The types GitHub is mapped onto, which a database must know before the mount is attached. */
export const types: Type.AnyEntity[] = [
  Organization.Organization,
  Person.Person,
  Repo.Repo,
  Issue.Issue,
  PullRequest.PullRequest,
  Authorship.IssueAuthor,
  Authorship.PullRequestAuthor,
];

const mappedType = (type: Type.AnyEntity) => ({
  typename: Type.getTypename(type),
  version: Type.getVersion(type),
  writable: false,
});

// A login and a repository's name are text, which is no object id, so every key is hashed.
const byLogin: Mount.IdStrategy = { kind: 'hash', columns: ['login'] };

// A pull request has the address of an issue too, which is the one a search gives.
const byAddress: Mount.IdStrategy = { kind: 'hash', columns: ['url'], strip: `${GITHUB_API_BASE}/repos/` };

/** The fields an issue and a pull request share; the service derives `repository_owner` and `repository_name`. */
const ticketFields: Mount.FieldMapping[] = [
  { kind: 'column', field: 'owner', column: 'repository_owner', filter: 'user' },
  { kind: 'column', field: 'repo', column: 'repository_name' },
  { kind: 'column', field: 'number', column: 'number', codec: 'number' },
  { kind: 'column', field: 'title', column: 'title', search: 'title' },
  { kind: 'column', field: 'url', column: 'html_url' },
  { kind: 'column', field: 'state', column: 'state', filter: 'state' },
  { kind: 'column', field: 'author', column: 'user.login', filter: 'author' },
  { kind: 'column', field: 'description', column: 'body' },
  { kind: 'column', field: 'createdAt', column: 'created_at', codec: 'iso-date', filter: 'created', sort: 'created' },
  { kind: 'column', field: 'updatedAt', column: 'updated_at', codec: 'iso-date', filter: 'updated', sort: 'updated' },
  {
    kind: 'ref',
    field: 'repository',
    columns: ['repository_url'],
    target: Type.getTypename(Repo.Repo),
    filter: 'repo',
  },
];

const authoredBy = (relation: Type.AnyEntity): Mount.RelationMapping => ({
  typename: Type.getTypename(relation),
  version: Type.getVersion(relation),
  columns: ['user.login'],
  target: Type.getTypename(Person.Person),
  filter: 'author',
});

/** Maps organizations, users, repositories, issues and pull requests onto the types a space already has for them. */
export const mount: Mount.Mount = {
  name: 'github',
  source: 'github',
  tag: 4,
  types: [
    {
      ...mappedType(Organization.Organization),
      table: 'orgs',
      id: byLogin,
      fields: [
        { kind: 'column', field: 'name', column: 'login', search: 'login' },
        { kind: 'column', field: 'image', column: 'avatar_url' },
        // A search gives the login and the picture alone.
        { kind: 'column', field: 'description', column: 'description', detail: true },
        { kind: 'column', field: 'website', column: 'blog', detail: true },
      ],
    },
    {
      ...mappedType(Person.Person),
      table: 'users',
      id: byLogin,
      fields: [
        { kind: 'column', field: 'nickname', column: 'login', search: 'login' },
        { kind: 'column', field: 'image', column: 'avatar_url' },
        { kind: 'column', field: 'fullName', column: 'name', detail: true },
      ],
    },
    {
      ...mappedType(Repo.Repo),
      table: 'repositories',
      id: byAddress,
      fields: [
        { kind: 'column', field: 'name', column: 'name', search: 'name' },
        { kind: 'column', field: 'owner', column: 'owner.login', filter: 'user' },
        { kind: 'column', field: 'url', column: 'html_url' },
        { kind: 'column', field: 'description', column: 'description' },
        { kind: 'column', field: 'language', column: 'language', filter: 'language' },
        { kind: 'column', field: 'stars', column: 'stargazers_count', codec: 'number', filter: 'stars', sort: 'stars' },
        { kind: 'column', field: 'defaultBranch', column: 'default_branch' },
        // The owner may be a user, whose login names no organization: the ref then resolves to nothing.
        {
          kind: 'ref',
          field: 'organization',
          columns: ['owner.login'],
          target: Type.getTypename(Organization.Organization),
          filter: 'user',
        },
      ],
    },
    {
      ...mappedType(Issue.Issue),
      table: 'issues',
      id: byAddress,
      fields: [...ticketFields, { kind: 'column', field: 'labels', column: 'label_names', codec: 'json' }],
      relations: [authoredBy(Authorship.IssueAuthor)],
    },
    {
      ...mappedType(PullRequest.PullRequest),
      table: 'pulls',
      id: byAddress,
      fields: [
        ...ticketFields,
        // A search gives a pull request as an issue, without its branches and its size.
        { kind: 'column', field: 'baseBranch', column: 'base.ref', detail: true },
        { kind: 'column', field: 'headBranch', column: 'head.ref', detail: true },
        { kind: 'column', field: 'headSha', column: 'head.sha', detail: true },
        { kind: 'column', field: 'additions', column: 'additions', codec: 'number', detail: true },
        { kind: 'column', field: 'deletions', column: 'deletions', codec: 'number', detail: true },
      ],
      relations: [authoredBy(Authorship.PullRequestAuthor)],
    },
  ],
};

export type ConnectOptions = {
  /** The connection's token, sent as a header with every request and kept out of every address and error. */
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

/** Connects to GitHub, or to whatever answers `fetch`; with no key the service answers as it does to anyone. */
export const connect = ({ key, fetch: answer }: ConnectOptions = {}): Effect.Effect<
  Connection,
  GitHubMountTokenError | SqlError.SqlError,
  Scope.Scope
> =>
  Effect.gen(function* () {
    // The placeholder of a token EDGE holds is no token, and GitHub would refuse every request made with it.
    if (isManagedAccessToken(key)) {
      return yield* Effect.fail(new GitHubMountTokenError());
    }
    const adapter = HttpAdapter.make({
      baseUrl: GITHUB_API_BASE,
      profile: GitHub.profile,
      // The lambda keeps the browser's `fetch` bound to the window.
      fetch: answer ?? ((request) => fetch(request)),
      ...(key ? { key } : {}),
    });
    return { adapters: { [mount.source]: adapter }, ids: yield* openIds };
  });

export type AttachError =
  | GitHubMountTokenError
  | Projection.InvalidMountError
  | SourceAdapter.SourceError
  | SqlError.SqlError;

export type Attached = {
  /** Reads GitHub alone. */
  projection: Projection.Projection;
  /** Reads the space, mapped rows and its own objects alike. */
  mounted: ProjectionMount.Mounted;
};

/**
 * Mounts a connection into a space for as long as the scope is open: GitHub's repositories, issues, pull requests,
 * users and organizations are among the objects `db.query` returns. The database must already know {@link types}.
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

/** Connects to GitHub and mounts it into a space for as long as the scope is open. */
export const attach = (db: EchoDatabase, options?: ConnectOptions): Effect.Effect<Attached, AttachError, Scope.Scope> =>
  connect(options).pipe(Effect.flatMap((connection) => attachConnection(db, connection)));
