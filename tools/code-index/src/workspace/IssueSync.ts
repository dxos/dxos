//
// Copyright 2026 DXOS.org
//
// @import-as-namespace
//

import * as Effect from 'effect/Effect';

import * as IssueMarkdown from './IssueMarkdown.ts';
import * as Issues from './Issues.ts';

/**
 * Two-way merge between the local database and the committed markdown directory. Both stores number
 * issues on their own, so the same number on both sides is the same issue only when it was created at
 * the same moment; otherwise the markdown one moves to a fresh number.
 */

export type Change =
  | { readonly kind: 'copy'; readonly to: 'sqlite' | 'md'; readonly id: string }
  | { readonly kind: 'merge'; readonly to: readonly ('sqlite' | 'md')[]; readonly id: string }
  | { readonly kind: 'renumber'; readonly from: string; readonly id: string };

export type Plan = {
  /** Records to write into the database. */
  readonly sqlite: readonly Issues.IssueRecord[];
  /** Records to write into the markdown directory. */
  readonly md: readonly Issues.IssueRecord[];
  readonly changes: readonly Change[];
};

const commentKey = (entry: Issues.Comment) => JSON.stringify([entry.created, entry.author, entry.text]);

/** Both discussions, each comment once, oldest first. */
const unionComments = (left: readonly Issues.Comment[], right: readonly Issues.Comment[]): Issues.Comment[] => {
  const seen = new Map<string, Issues.Comment>();
  for (const entry of [...left, ...right]) {
    seen.set(commentKey(entry), entry);
  }
  return [...seen.values()].sort((first, second) => first.created - second.created);
};

/** One issue as both sides hold it: the later edit's fields, both discussions; the database's screenshot. */
export const mergeRecord = (sqlite: Issues.IssueRecord, md: Issues.IssueRecord): Issues.IssueRecord => {
  // On a tie the database wins, as the store the UI files into.
  const latest = md.issue.updated > sqlite.issue.updated ? md : sqlite;
  return {
    issue: {
      ...latest.issue,
      updated: Math.max(sqlite.issue.updated, md.issue.updated),
      screenshotType: sqlite.issue.screenshotType ?? md.issue.screenshotType,
    },
    comments: unionComments(sqlite.comments, md.comments),
  };
};

const same = (left: Issues.IssueRecord, right: Issues.IssueRecord) =>
  IssueMarkdown.format(left) === IssueMarkdown.format(right);

const renumbered = (record: Issues.IssueRecord, number: number): Issues.IssueRecord => ({
  issue: { ...record.issue, number, id: Issues.formatId(number) },
  comments: record.comments,
});

/** What a sync writes where; pure, so the rules are testable without either store. */
export const plan = (sqlite: readonly Issues.IssueRecord[], md: readonly Issues.IssueRecord[]): Plan => {
  const toSqlite: Issues.IssueRecord[] = [];
  const toMd: Issues.IssueRecord[] = [];
  const changes: Change[] = [];
  const bySqlite = new Map(sqlite.map((record) => [record.issue.number, record]));
  const byMd = new Map(md.map((record) => [record.issue.number, record]));
  let next = Math.max(0, ...bySqlite.keys(), ...byMd.keys()) + 1;

  for (const number of [...new Set([...bySqlite.keys(), ...byMd.keys()])].sort((left, right) => left - right)) {
    const local = bySqlite.get(number);
    const committed = byMd.get(number);
    if (local && !committed) {
      toMd.push(local);
      changes.push({ kind: 'copy', to: 'md', id: local.issue.id });
    } else if (committed && !local) {
      toSqlite.push(committed);
      changes.push({ kind: 'copy', to: 'sqlite', id: committed.issue.id });
    } else if (local && committed && local.issue.created !== committed.issue.created) {
      // The database keeps the number, since a screenshot and the UI's links refer to it.
      const moved = renumbered(committed, next++);
      toMd.push(local, moved);
      toSqlite.push(moved);
      changes.push({ kind: 'renumber', from: committed.issue.id, id: moved.issue.id });
    } else if (local && committed) {
      const merged = mergeRecord(local, committed);
      // The database write never touches the screenshot, so compare it as the database would hold it.
      const sqliteStale = !same(
        { ...merged, issue: { ...merged.issue, screenshotType: local.issue.screenshotType } },
        local,
      );
      const mdStale = !same(merged, committed);
      if (sqliteStale) {
        toSqlite.push(merged);
      }
      if (mdStale) {
        toMd.push(merged);
      }
      if (sqliteStale || mdStale) {
        changes.push({
          kind: 'merge',
          to: [...(sqliteStale ? ['sqlite' as const] : []), ...(mdStale ? ['md' as const] : [])],
          id: merged.issue.id,
        });
      }
    }
  }
  return { sqlite: toSqlite, md: toMd, changes };
};

export const describe = (change: Change): string =>
  change.kind === 'copy'
    ? `${change.id} ${change.to === 'md' ? 'database → md' : 'md → database'}`
    : change.kind === 'merge'
      ? `${change.id} merged into ${change.to.map((side) => (side === 'md' ? 'md' : 'database')).join(' and ')}`
      : `warning: ${change.from} in md collides with a different ${change.from} in the database; it is now ${change.id}`;

/** Brings both stores to the same issues and returns what changed. */
export const sync = (sqlite: Issues.Api, md: Issues.Api): Effect.Effect<Plan, Issues.IssuesError> =>
  Effect.gen(function* () {
    const result = plan(yield* sqlite.records(), yield* md.records());
    yield* Effect.forEach(result.sqlite, sqlite.put, { discard: true });
    yield* Effect.forEach(result.md, md.put, { discard: true });
    return result;
  });
