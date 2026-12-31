//
// Copyright 2026 DXOS.org
//

// The shape of the files on the local disk that the DXOS workspace is read from. A script writes them and the story
// reads them; git ignores them, since they hold real people.

import { type Key, type Row } from '../mapping.ts';

/** The key sources of the services, which also name them in a snapshot. */
export const SOURCES = {
  hub: 'hub.dxos.network',
  github: 'github.com',
  linear: 'linear.app',
  discord: 'discord.com',
  posthog: 'posthog.com',
} as const;

export type ServiceName = keyof typeof SOURCES;

/** What of a table was taken: at most so many rows, of all that the service says there are. */
export type Window = {
  limit: number;
  /** Absent where the service does not say. */
  total?: number;
  /** Which rows were asked for, where that is not all of them. */
  of?: string;
};

export type Table = { rows: Row[]; window: Window };

/** The rows of each service at one time. */
export type Snapshot = {
  /** ISO time. */
  taken: string;
  /** Rows by key source, then by table. */
  mounts: Record<string, Record<string, Row[]>>;
  windows: Record<string, Record<string, Window>>;
  /** Why a service has no rows, by key source. */
  failed: Record<string, string>;
};

/** Accounts that are one person, which no service says. */
export type PersonLink = {
  /** An address of the person, which is one more key. */
  email?: string;
  keys: Key[];
  /**
   * The fetch script makes the suggested links anew each time and leaves all others alone. Those with no source are kept
   * by hand as the manual ones are. A rejected one joins nothing, and keeps its keys from being suggested again.
   */
  source?: 'manual' | 'suggested' | 'rejected';
};

export type PersonLinks = { links: PersonLink[] };

/** The ids of the groups, which the code defines; who is in them is in a file. */
export type GroupId = 'core-team' | 'hub-admins' | 'community';

/** The members of the groups, each by any key of theirs. */
export type GroupMembers = { groups: Record<GroupId, Key[]> };

/** Everything the workspace is made from. */
export type WorkspaceFiles = { snapshot: Snapshot; links: PersonLinks; members: GroupMembers };

/** Where the files are, from the root of the package. */
export const FILES = {
  directory: 'workspace-data',
  snapshot: 'snapshot.json',
  links: 'person-links.json',
  members: 'group-members.json',
} as const;

/** The command that makes the files. */
export const FETCH_COMMAND = 'moon run plugin-explorer:fetch-workspace';

/** The form an address has as a key. */
export const normalizeAddress = (address: string): string => address.trim().toLowerCase();

/** Cuts a table to its limit, and notes the limit with how many rows there are in all. */
export const tableOf = (rows: readonly Row[], window: Window): Table => ({
  rows: rows.slice(0, window.limit),
  window,
});

/** Adds the tables of a service to a snapshot, in place of those it had. */
export const withService = (snapshot: Snapshot, source: string, tables: Readonly<Record<string, Table>>): Snapshot => {
  const { [source]: _, ...failed } = snapshot.failed;
  const pick = <T>(of: (table: Table) => T) =>
    Object.fromEntries(Object.entries(tables).map(([name, table]) => [name, of(table)]));
  return {
    ...snapshot,
    mounts: { ...snapshot.mounts, [source]: pick(({ rows }) => rows) },
    windows: { ...snapshot.windows, [source]: pick(({ window }) => window) },
    failed,
  };
};
