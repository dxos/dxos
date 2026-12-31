//
// Copyright 2026 DXOS.org
//

// The rows a page makes objects of. The database keeps a document for each object and takes about 15 ms to make one,
// so a page of the whole snapshot would open after two minutes.

import { type Row } from '../mapping.ts';
import { type Snapshot, SOURCES, type WorkspaceFiles, normalizeAddress } from './snapshot.ts';
import { pullKeyOf } from './sources.ts';

/** The most rows of a table, and the column whose highest values are taken first; the order given otherwise. */
type Take = { limit: number; newest?: string };

/** By key source, then by table; a table that is not named is taken whole. */
export const PAGE_LIMITS: Readonly<Record<string, Readonly<Record<string, Take>>>> = {
  [SOURCES.hub]: { account: { limit: 60 }, waitlist: { limit: 40, newest: 'createdAt' } },
  [SOURCES.github]: {
    repos: { limit: 40, newest: 'pushedAt' },
    pulls: { limit: 100 },
    issues: { limit: 40, newest: 'updatedAt' },
    releases: { limit: 40, newest: 'publishedAt' },
    workflows: { limit: 60 },
    runs: { limit: 80, newest: 'startedAt' },
    packages: { limit: 30 },
    versions: { limit: 90, newest: 'publishedAt' },
  },
  [SOURCES.linear]: { issues: { limit: 120 } },
  [SOURCES.discord]: { messages: { limit: 120, newest: 'createdAt' } },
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

/** Cuts a snapshot to what a page can hold, with what is linked taken before what is not. */
export const pageOf = ({ snapshot, links: { links }, members }: WorkspaceFiles): Snapshot => {
  const rowsOf = (source: string, table: string) => snapshot.mounts[source]?.[table] ?? [];
  const taken = (source: string, table: string, rows = rowsOf(source, table)) => {
    const limits = PAGE_LIMITS[source]?.[table];
    return limits ? take(rows, limits) : [...rows];
  };

  // An account that something else names says more than one that nothing does.
  const known = new Set<Row[string]>([
    ...links.flatMap(({ email, keys }) => [normalizeAddress(email), ...keys.map(({ id }) => id)]),
    ...Object.values(members.groups).flatMap((keys) => keys.map(({ id }) => id)),
    ...rowsOf(SOURCES.github, 'member_emails').map(({ email }) => email),
    ...rowsOf(SOURCES.linear, 'users').map(({ email }) => email),
    ...rowsOf(SOURCES.posthog, 'persons').flatMap(({ email, identityDid }) => [email, identityDid]),
    ...rowsOf(SOURCES.hub, 'code').map(({ redeemedByIdentityDid }) => redeemedByIdentityDid),
  ]);
  known.delete(null);
  const accounts = first(rowsOf(SOURCES.hub, 'account'), (row) => known.has(row.email) || known.has(row.identityDid));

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
    [SOURCES.hub]: { account: taken(SOURCES.hub, 'account', accounts) },
    [SOURCES.github]: {
      pulls: taken(SOURCES.github, 'pulls', pulls),
      packages,
      versions: taken(SOURCES.github, 'versions', versions),
      workflows: taken(SOURCES.github, 'workflows', workflows),
    },
    [SOURCES.linear]: { issues: taken(SOURCES.linear, 'issues', issues) },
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
