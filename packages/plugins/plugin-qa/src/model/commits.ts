//
// Copyright 2026 DXOS.org
//

import { type Commit, type RunSummary, type Source, type TestStatus } from '@dxos/qa';

import { type Turn } from './measure.ts';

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

/** A run of one test, on the commit it tested. */
export type TestedRun = { run: RunSummary; status: TestStatus };

export type TimelineCommit = { commit: Commit; runs: readonly TestedRun[]; suspect: boolean };

export type TimelineRow =
  | ({ type: 'commit' } & TimelineCommit)
  /** Commits in a row with nothing to say. */
  | { type: 'fold'; suspect: boolean; commits: readonly TimelineCommit[] };

/** With more suspects than this, only the tested ones are worth a row before someone asks for the rest. */
const MAX_SUSPECTS = 12;

export type TimelineOptions = {
  history: CommitHistory;
  /** Newest first. */
  runs: readonly TestedRun[];
  /** The run whose line is shown. */
  selectedRunId?: string;
  suspects?: Suspects;
};

/** The line of history a test ran on, newest first, folded to where something happened to the test. */
export const timelineOf = ({ history, runs, selectedRunId, suspects }: TimelineOptions): TimelineRow[] => {
  const selected = (runs.find(({ run }) => run.run.id === selectedRunId) ?? runs.at(0))?.run.source.commit;
  // The newest run whose line has the selected commit, so that what came after it shows too.
  const head = runs.find(({ run }) => lineFrom(history, run.source.commit).some(({ hash }) => hash === selected));
  if (!head) {
    return [];
  }
  const line = lineFrom(history, head.run.source.commit);

  const runsOf = Map.groupBy(runs, ({ run }) => run.source.commit);
  const suspected = new Set(suspects?.type === 'commits' ? suspects.commits.map(({ hash }) => hash) : []);
  const last = line.findLastIndex(({ hash }) => runsOf.has(hash));
  const commits = line.slice(0, last + 1).map((commit): TimelineCommit => ({
    commit,
    runs: runsOf.get(commit.hash) ?? [],
    suspect: suspected.has(commit.hash),
  }));

  const tested = commits.filter(({ runs }) => runs.length > 0);
  const hasFailed = ({ runs }: TimelineCommit) => runs.some(({ status }) => status === 'failed');
  const kept = new Set<TimelineCommit>(
    tested.filter(
      (commit, index) =>
        index === 0 ||
        commit.commit.hash === selected ||
        commit.suspect ||
        // The last run before the suspects, and both sides of any other failure.
        tested[index - 1].suspect ||
        [tested[index - 1], tested[index + 1]].some((beside) => beside && hasFailed(beside) !== hasFailed(commit)),
    ),
  );

  const rows: TimelineRow[] = [];
  let quiet: TimelineCommit[] = [];
  const flush = () => {
    const [first] = quiet;
    if (quiet.length === 1) {
      rows.push({ type: 'commit', ...first });
    } else if (first) {
      rows.push({ type: 'fold', suspect: first.suspect, commits: quiet });
    }
    quiet = [];
  };
  for (const commit of commits) {
    if (kept.has(commit) || (commit.suspect && suspected.size <= MAX_SUSPECTS)) {
      flush();
      rows.push({ type: 'commit', ...commit });
      continue;
    }
    if (quiet.length > 0 && quiet[0].suspect !== commit.suspect) {
      flush();
    }
    quiet.push(commit);
  }
  flush();
  return rows;
};
