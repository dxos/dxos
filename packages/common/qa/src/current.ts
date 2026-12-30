//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { Counts, type TestRow } from './matrix.ts';
import { type TestKind, type TestStatus } from './report.ts';
import { statusOfRun } from './totals.ts';

/**
 * How many days a test counts after it last ran. The whole suite runs on weekdays and at times misses one, so less
 * would drop tests that still exist.
 */
export const CURRENT_DAYS = 7;

/** The most tests one count is made of. */
export const MAX_CURRENT_TESTS = 100_000;

/** The tests that exist, by how each went when it last ran. */
export const CurrentCounts = Schema.Struct({
  counts: Counts,
  /** When the newest run in it started; absent when there is none. */
  newestAt: Schema.optional(Schema.String),
  /** How many days a test counts after it last ran. */
  days: Schema.Finite,
  readAt: Schema.String,
  truncated: Schema.Boolean,
});
export interface CurrentCounts extends Schema.Schema.Type<typeof CurrentCounts> {}

/** How a test went in the last run that had it. */
export type LastResult = {
  testId: string;
  kind: TestKind;
  variant?: string;
  file?: string;
  status: TestStatus;
  /** When the first report of the run started, since the parts of a run start minutes apart. */
  runStartedAt: string;
};

/** The last result of each test in the rows, which hold whole runs. */
export const lastResults = (rows: readonly TestRow[]): LastResult[] => {
  const startOf = new Map<string, string>();
  for (const { run_id: runId, run_started_at: startedAt } of rows) {
    const known = startOf.get(runId);
    if (known === undefined || startedAt < known) {
      startOf.set(runId, startedAt);
    }
  }
  const byTest = Map.groupBy(
    rows.filter(({ stage }) => stage === ''),
    ({ test_id: testId }) => testId,
  );
  return [...byTest].map(([testId, ofTest]) => {
    const { runId, runStartedAt } = ofTest
      .map(({ run_id: runId, run_started_at: startedAt }) => ({
        runId,
        runStartedAt: startOf.get(runId) ?? startedAt,
      }))
      .reduce((latest, run) => (run.runStartedAt > latest.runStartedAt ? run : latest));
    const ofRun = ofTest.filter((row) => row.run_id === runId);
    const { kind, variant, file } = ofRun[ofRun.length - 1];
    return {
      testId,
      kind,
      ...(variant === null ? {} : { variant }),
      ...(file === null ? {} : { file }),
      status: statusOfRun(ofRun.map(({ status }) => status)),
      runStartedAt,
    };
  });
};

/** Of results that no run is in twice, the newer one of each test. */
export const mergeLastResults = (...parts: readonly (readonly LastResult[])[]): LastResult[] => {
  const merged = new Map<string, LastResult>();
  for (const next of parts.flat()) {
    const known = merged.get(next.testId);
    if (!known || next.runStartedAt > known.runStartedAt) {
      merged.set(next.testId, next);
    }
  }
  return [...merged.values()];
};

/** A browser runs a file on its own, so another one's run says nothing of its tests. */
const fileKeyOf = ({ file, kind, variant }: LastResult): string | undefined =>
  file === undefined ? undefined : JSON.stringify([file, kind, variant]);

/**
 * The results of tests that still exist. When a file ran again without one of its tests, that test was removed or renamed,
 * and nothing will ever replace its result. The tests of a removed file stay until they are too old to be read.
 */
export const withoutRemoved = (results: readonly LastResult[]): LastResult[] => {
  const lastRunOf = new Map<string, string>();
  for (const result of results) {
    const key = fileKeyOf(result);
    if (key !== undefined && result.runStartedAt > (lastRunOf.get(key) ?? '')) {
      lastRunOf.set(key, result.runStartedAt);
    }
  }
  return results.filter((result) => {
    const key = fileKeyOf(result);
    return key === undefined || result.runStartedAt === lastRunOf.get(key);
  });
};

/** Counts the tests that exist by their last result. A demo checks nothing, so it is not one. */
export const countCurrent = (results: readonly LastResult[]): Pick<CurrentCounts, 'counts' | 'newestAt'> => {
  const counts = { passed: 0, failed: 0, flaky: 0, skipped: 0 };
  let newestAt: string | undefined;
  for (const { status, runStartedAt } of withoutRemoved(results.filter(({ kind }) => kind !== 'demo'))) {
    counts[status]++;
    if (newestAt === undefined || runStartedAt > newestAt) {
      newestAt = runStartedAt;
    }
  }
  return { counts, ...(newestAt === undefined ? {} : { newestAt }) };
};
