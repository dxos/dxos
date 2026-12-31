//
// Copyright 2026 DXOS.org
//

// The rows a page makes objects of. The database keeps a document for each object and takes about 15 ms to make one,
// so a page of the whole snapshot would open after two minutes.

import { Type } from '@dxos/echo';
import { Person } from '@dxos/types';

import { type Key, type Row, assemble } from '../mapping.ts';
import { type Snapshot, SOURCES, type WorkspaceFiles, normalizeAddress } from './snapshot.ts';
import { pullKeyOf, sourcesOf } from './sources.ts';

const PERSON = Type.getTypename(Person.Person);

/** The most rows of a table, and the column whose highest values are taken first; the order given otherwise. */
type Take = { limit: number; newest?: string };

/** By key source, then by table; a table that is not named is taken whole. */
export const PAGE_LIMITS: Readonly<Record<string, Readonly<Record<string, Take>>>> = {
  [SOURCES.hub]: { account: { limit: 60 }, waitlist: { limit: 40 } },
  [SOURCES.github]: {
    repos: { limit: 40, newest: 'pushedAt' },
    pulls: { limit: 100 },
    issues: { limit: 60 },
    releases: { limit: 40, newest: 'publishedAt' },
    workflows: { limit: 60 },
    runs: { limit: 80, newest: 'startedAt' },
    packages: { limit: 30 },
    versions: { limit: 90, newest: 'publishedAt' },
  },
  [SOURCES.linear]: { issues: { limit: 140 } },
  [SOURCES.discord]: { messages: { limit: 240 } },
  [SOURCES.posthog]: { events: { limit: 40, newest: 'lastSeenAt' }, insights: { limit: 40, newest: 'updatedAt' } },
};

const newest = (rows: readonly Row[], column: string): Row[] =>
  [...rows].sort((left, right) => String(right[column] ?? '').localeCompare(String(left[column] ?? '')));

const take = (rows: readonly Row[], { limit, newest: column }: Take): Row[] =>
  (column === undefined ? rows : newest(rows, column)).slice(0, limit);

/** Moves the rows that pass to the front, and keeps the order of both halves. */
const first = (rows: readonly Row[], passes: (row: Row) => boolean): Row[] => [
  ...rows.filter(passes),
  ...rows.filter((row) => !passes(row)),
];

const textOf = ({ source, id }: Key): string => `${source} ${id}`;

/** Where a person stands when the rows of people are cut: a group, or accounts in several services, puts them first. */
type Standing = { person: number; tier: number };

const standings = (files: WorkspaceFiles): Map<string, Standing> => {
  const core = new Set((files.members.groups['core-team'] ?? []).map(textOf));
  const people = assemble(sourcesOf(files.snapshot, files.links)).filter(({ typename }) => typename === PERSON);
  return new Map(
    people.flatMap(({ parts }, person) => {
      const keys = parts.flatMap((part) => part.keys.map(textOf));
      // A row of keys alone says who a person is, and is no account.
      const services = new Set(
        parts.flatMap(({ origin, fields, facets }) =>
          origin.kind === 'orm' && fields.length + facets.length > 0 ? [origin.mount] : [],
        ),
      );
      const tier = keys.some((key) => core.has(key)) ? 0 : services.size > 1 ? 1 : 2;
      return keys.map((key) => [key, { person, tier }] as const);
    }),
  );
};

/** Puts the rows of the people who stand first in front, one of each person in turn, so that no one takes all places. */
const byPerson = (rows: readonly Row[], standing: Map<string, Standing>, source: string, column: string): Row[] => {
  const taken = new Map<number, number>();
  return rows
    .map((row) => {
      const found = standing.get(textOf({ source, id: String(row[column]) }));
      const turn = found ? (taken.get(found.person) ?? 0) : 0;
      if (found) {
        taken.set(found.person, turn + 1);
      }
      return { row, tier: found?.tier ?? 3, turn };
    })
    .sort((left, right) => left.tier - right.tier || left.turn - right.turn)
    .map(({ row }) => row);
};

/** Cuts a snapshot to what a page can hold, with what is linked taken before what is not. */
export const pageOf = (files: WorkspaceFiles): Snapshot => {
  const {
    snapshot,
    links: { links },
    members,
  } = files;
  const standing = standings(files);
  const rowsOf = (source: string, table: string) => snapshot.mounts[source]?.[table] ?? [];
  const taken = (source: string, table: string, rows = rowsOf(source, table)) => {
    const limits = PAGE_LIMITS[source]?.[table];
    return limits ? take(rows, limits) : [...rows];
  };

  // An account that something else names says more than one that nothing does.
  const known = new Set<Row[string]>([
    ...links.flatMap(({ email, keys }) => [email ? normalizeAddress(email) : null, ...keys.map(({ id }) => id)]),
    ...Object.values(members.groups).flatMap((keys) => keys.map(({ id }) => id)),
    ...rowsOf(SOURCES.github, 'member_emails').map(({ email }) => email),
    ...rowsOf(SOURCES.linear, 'users').map(({ email }) => email),
    ...rowsOf(SOURCES.posthog, 'persons').flatMap(({ email, identityDid }) => [email, identityDid]),
    ...rowsOf(SOURCES.linear, 'feedback').map(({ senderId }) => senderId),
    ...rowsOf(SOURCES.hub, 'code').map(({ redeemedByIdentityDid }) => redeemedByIdentityDid),
  ]);
  known.delete(null);
  const accounts = first(rowsOf(SOURCES.hub, 'account'), (row) => known.has(row.email) || known.has(row.identityDid));
  const addresses = new Set(
    sourcesOf(snapshot, files.links).flatMap(({ tables }) => (tables.waitlisted ?? []).map(({ email }) => email)),
  );
  const waitlist = first(newest(rowsOf(SOURCES.hub, 'waitlist'), 'createdAt'), ({ email }) => addresses.has(email));

  const packages = taken(SOURCES.github, 'packages');
  const names = new Set(packages.map(({ name }) => name));
  const released = new Set(rowsOf(SOURCES.github, 'package_releases').map(({ version }) => version));
  const versions = rowsOf(SOURCES.github, 'versions').filter(
    ({ name, version, distTags }) => names.has(name) && (released.has(version) || distTags),
  );
  const workflows = first(rowsOf(SOURCES.github, 'workflows'), ({ id }) =>
    rowsOf(SOURCES.github, 'runs').some(({ workflowId }) => workflowId === id),
  );

  // The pull requests and issues that are attached to each other come first, so that the page shows how they meet.
  const pullKey = ({ repo, number }: Row) => `${repo}/${number}`;
  const pullKeys = new Set(rowsOf(SOURCES.github, 'pulls').map(pullKey));
  const attached = rowsOf(SOURCES.linear, 'attachments').flatMap(({ issueId, url }) => {
    const key = pullKeyOf(url);
    return key && pullKeys.has(key) ? [{ issueId, key }] : [];
  });
  const attachedPulls = new Set(attached.map(({ key }) => key));
  const attachedIssues = new Set(attached.map(({ issueId }) => issueId));
  const pulls = first(newest(rowsOf(SOURCES.github, 'pulls'), 'updatedAt'), (row) => attachedPulls.has(pullKey(row)));
  const issues = first(newest(rowsOf(SOURCES.linear, 'issues'), 'updatedAt'), ({ id }) => attachedIssues.has(id));

  const chosen: Record<string, Record<string, Row[]>> = {
    [SOURCES.hub]: {
      account: taken(SOURCES.hub, 'account', accounts),
      waitlist: taken(SOURCES.hub, 'waitlist', waitlist),
    },
    [SOURCES.github]: {
      pulls: taken(SOURCES.github, 'pulls', byPerson(pulls, standing, SOURCES.github, 'author')),
      issues: taken(
        SOURCES.github,
        'issues',
        byPerson(newest(rowsOf(SOURCES.github, 'issues'), 'updatedAt'), standing, SOURCES.github, 'author'),
      ),
      packages,
      versions: taken(SOURCES.github, 'versions', versions),
      workflows: taken(SOURCES.github, 'workflows', workflows),
    },
    [SOURCES.linear]: {
      issues: taken(SOURCES.linear, 'issues', byPerson(issues, standing, SOURCES.linear, 'assigneeId')),
    },
    [SOURCES.discord]: {
      messages: taken(
        SOURCES.discord,
        'messages',
        byPerson(newest(rowsOf(SOURCES.discord, 'messages'), 'createdAt'), standing, SOURCES.discord, 'authorId'),
      ),
    },
  };
  return {
    ...snapshot,
    mounts: Object.fromEntries(
      Object.entries(snapshot.mounts).map(([source, tables]) => [
        source,
        Object.fromEntries(
          Object.keys(tables).map((table) => [table, chosen[source]?.[table] ?? taken(source, table)]),
        ),
      ]),
    ),
  };
};
