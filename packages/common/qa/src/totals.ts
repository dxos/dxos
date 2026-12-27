//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { Counts, type TestRow } from './matrix.ts';
import { TestKind, TestStatus } from './report.ts';

/** One test, summed over the runs of a period. */
export const TestTotals = Schema.Struct({
  testId: Schema.String,
  path: Schema.Array(Schema.String),
  variant: Schema.optional(Schema.String),
  kind: TestKind,
  /** Where it was when it last ran. */
  file: Schema.optional(Schema.String),
  flows: Schema.optional(Schema.Array(Schema.String)),
  /** In how many runs it had each status. */
  counts: Counts,
  /** The mean over the runs that did not skip it; absent when all did. */
  durationMs: Schema.optional(Schema.Finite),
  last: Schema.Struct({
    status: TestStatus,
    /** When the run started. */
    startedAt: Schema.String,
    /** The first 300 characters, when it failed. */
    error: Schema.optional(Schema.String),
  }),
});
export interface TestTotals extends Schema.Schema.Type<typeof TestTotals> {}

export const TestTotalsList = Schema.Struct({
  /** The one that ran last is first. */
  tests: Schema.Array(TestTotals),
  since: Schema.String,
  readAt: Schema.String,
  truncated: Schema.Boolean,
});
export interface TestTotalsList extends Schema.Schema.Type<typeof TestTotalsList> {}

/** The most tests one answer has. */
export const MAX_TEST_TOTALS = 20_000;

/**
 * The status of a test in a run that may have several results of it, one for each attempt at the job. One that failed
 * in one attempt and passed in another is flaky, as it is within an attempt.
 */
export const statusOfRun = (statuses: readonly TestStatus[]): TestStatus => {
  const failed = statuses.some((status) => status === 'failed' || status === 'flaky');
  const passed = statuses.some((status) => status === 'passed' || status === 'flaky');
  return failed && passed ? 'flaky' : failed ? 'failed' : passed ? 'passed' : 'skipped';
};

/** To a hundredth, which is finer than the timer and keeps the answer small. */
const roundMs = (value: number): number => Math.round(value * 100) / 100;

const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

const scoredRuns = ({ passed, failed, flaky }: Counts): number => passed + failed + flaky;

const byLastRun = (left: TestTotals, right: TestTotals): number =>
  right.last.startedAt.localeCompare(left.last.startedAt) || left.testId.localeCompare(right.testId);

/** Sums rows by test, each run counting once; a stage's row is left out. */
export const totalTests = (rows: readonly TestRow[]): TestTotals[] => {
  const byTest = Map.groupBy(
    rows.filter(({ stage }) => stage === ''),
    ({ test_id }) => test_id,
  );
  return [...byTest.values()]
    .map((ofTest): TestTotals => {
      const counts = { passed: 0, failed: 0, flaky: 0, skipped: 0 };
      const durations: number[] = [];
      const runs = [...Map.groupBy(ofTest, ({ run_id }) => run_id).values()].map((ofRun) => {
        const status = statusOfRun(ofRun.map(({ status }) => status));
        counts[status]++;
        const scored = ofRun.filter(({ status }) => status !== 'skipped');
        if (scored.length > 0) {
          durations.push(mean(scored.map(({ duration_ms }) => duration_ms)));
        }
        return { status, row: ofRun[ofRun.length - 1] };
      });
      const { status, row } = runs.reduce((latest, run) =>
        run.row.run_started_at > latest.row.run_started_at ? run : latest,
      );
      return {
        testId: row.test_id,
        path: row.path,
        ...(row.variant === null ? {} : { variant: row.variant }),
        kind: row.kind,
        ...(row.file === null ? {} : { file: row.file }),
        ...(row.flows.length > 0 ? { flows: row.flows } : {}),
        counts,
        ...(durations.length > 0 ? { durationMs: roundMs(mean(durations)) } : {}),
        last: {
          status,
          startedAt: row.run_started_at,
          ...(status === 'failed' && row.error !== null ? { error: row.error } : {}),
        },
      };
    })
    .sort(byLastRun);
};

/** Adds up totals that no run is in twice. */
export const mergeTotals = (...parts: readonly (readonly TestTotals[])[]): TestTotals[] => {
  const merged = new Map<string, TestTotals>();
  for (const next of parts.flat()) {
    const known = merged.get(next.testId);
    if (!known) {
      merged.set(next.testId, next);
      continue;
    }
    const weights = [known, next].map(({ counts }) => scoredRuns(counts));
    const { durationMs: _, ...latest } = byLastRun(known, next) <= 0 ? known : next;
    merged.set(next.testId, {
      ...latest,
      counts: {
        passed: known.counts.passed + next.counts.passed,
        failed: known.counts.failed + next.counts.failed,
        flaky: known.counts.flaky + next.counts.flaky,
        skipped: known.counts.skipped + next.counts.skipped,
      },
      ...(weights[0] + weights[1] > 0
        ? {
            durationMs: roundMs(
              ((known.durationMs ?? 0) * weights[0] + (next.durationMs ?? 0) * weights[1]) / (weights[0] + weights[1]),
            ),
          }
        : {}),
    });
  }
  return [...merged.values()].sort(byLastRun);
};
