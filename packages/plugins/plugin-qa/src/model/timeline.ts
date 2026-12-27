//
// Copyright 2026 DXOS.org
//

import { type Commit, type CommitHistory, type RunSummary, type Suspects, type TestStatus, lineFrom } from '@dxos/qa';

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
