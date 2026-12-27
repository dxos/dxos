//
// Copyright 2026 DXOS.org
//

import { type RunSummary } from './matrix.ts';
import { type Commit, type Source, type TestStatus } from './report.ts';

/** Every commit known, by its hash; following the parents gives the line of history a run tested. */
export type CommitHistory = ReadonlyMap<string, Commit>;

/** Where a line of history starts. */
export type Head = { repository: string; head: string };

/** Branches read at once; each costs a call, and the latest runs are on few. */
const MAX_HEADS = 8;

/** The newest commit tested on each branch, whose lines together hold the commits of every run. */
export const headsOf = (runs: readonly RunSummary[]): Head[] => {
  const heads = new Map<string, Head>();
  for (const { source } of [...runs].sort((left, right) => right.run.startedAt.localeCompare(left.run.startedAt))) {
    const branch = `${source.repository}#${source.branch ?? ''}`;
    if (!heads.has(branch)) {
      heads.set(branch, { repository: source.repository, head: source.commit });
    }
  }
  return [...heads.values()].slice(0, MAX_HEADS);
};

export const historyOf = (lines: readonly (readonly Commit[])[]): CommitHistory => {
  const history = new Map<string, Commit>();
  for (const commit of lines.flat()) {
    // A line can end at a commit whose parent only another line knows.
    if (commit.parent !== undefined || !history.has(commit.hash)) {
      history.set(commit.hash, commit);
    }
  }
  return history;
};

/** The commits from this one back, newest first, as far as they are known. */
export const lineFrom = (history: CommitHistory, hash: string): Commit[] => {
  const line = new Set<Commit>();
  for (let commit = history.get(hash); commit && !line.has(commit);) {
    line.add(commit);
    commit = commit.parent === undefined ? undefined : history.get(commit.parent);
  }
  return [...line];
};

/** What can have changed a test between two runs. */
export type Suspects =
  /** One of these did it, newest first. */
  | { type: 'commits'; commits: readonly Commit[] }
  /** Both runs tested one commit, so the test is flaky or its environment changed. */
  | { type: 'same' }
  /** A run tested changes that no commit holds. */
  | { type: 'uncommitted' }
  /** No run before it did otherwise. */
  | { type: 'no-earlier' }
  /** The earlier run's commit is not on the later one's line, as far as that is known. */
  | { type: 'unknown' };

/** The commits after the last run of the old kind, up to the first of the new; undefined without any history. */
export const suspectsOf = (history: CommitHistory, before: Source | undefined, after: Source): Suspects | undefined => {
  if (!history.has(after.commit)) {
    return undefined;
  }
  if (!before) {
    return { type: 'no-earlier' };
  }
  if (before.dirty || after.dirty) {
    return { type: 'uncommitted' };
  }
  if (before.commit === after.commit) {
    return { type: 'same' };
  }
  const line = lineFrom(history, after.commit);
  const end = line.findIndex(({ hash }) => hash === before.commit);
  return end < 0 ? { type: 'unknown' } : { type: 'commits', commits: line.slice(0, end) };
};

type Outcome = { status: TestStatus } | null;

const hasRun = (outcome: Outcome | undefined): boolean => !!outcome && outcome.status !== 'skipped';

/** Two runs, by index: the last that was as before, absent when none was, and the first that was not. */
export type Turn = { before?: number; at: number };

/** The turn at a run where a test changed; the run before it is the last in which the test ran. */
export const turnAt = (outcomes: readonly Outcome[], at: number): Turn => {
  const before = outcomes.findLastIndex((outcome, index) => index < at && hasRun(outcome));
  return { at, ...(before < 0 ? {} : { before }) };
};

/** Where the failures around a run began, or the latest ones when it did not fail; oldest first. */
export const failureTurn = (outcomes: readonly Outcome[], selected: number): Turn | undefined => {
  const isFailed = (outcome: Outcome | undefined) => outcome?.status === 'failed';
  const from = isFailed(outcomes[selected]) ? selected : outcomes.findLastIndex(isFailed);
  if (from < 0) {
    return undefined;
  }
  const lastGreen = outcomes.findLastIndex((outcome, index) => index < from && hasRun(outcome) && !isFailed(outcome));
  return turnAt(
    outcomes,
    outcomes.findIndex((outcome, index) => index > lastGreen && isFailed(outcome)),
  );
};
