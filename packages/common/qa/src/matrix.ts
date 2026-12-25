//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import * as Struct from 'effect/Struct';

import { pathKey, testId } from './identity.ts';
import { Commit, Machine, Metric, type Metrics, Run, RunReport, Source, TestKind, TestStatus } from './report.ts';

export const Counts = Schema.Struct({
  passed: Schema.Finite,
  failed: Schema.Finite,
  flaky: Schema.Finite,
  skipped: Schema.Finite,
});
export interface Counts extends Schema.Schema.Type<typeof Counts> {}

/** A run, summed over its reports. */
export const RunSummary = Schema.Struct({
  run: Run,
  source: Source,
  machines: Schema.Array(Machine),
  counts: Counts,
  /** The mean over tests that were not skipped; absent when there are none. */
  score: Schema.optional(Schema.Finite),
  durationMs: Schema.Finite,
});
export interface RunSummary extends Schema.Schema.Type<typeof RunSummary> {}

/** One test or stage in one run. */
export const Cell = Schema.Struct({
  status: TestStatus,
  score: Schema.optional(Schema.Finite),
  durationMs: Schema.Finite,
  metrics: Schema.Record(Schema.String, Schema.Finite),
});
export interface Cell extends Schema.Schema.Type<typeof Cell> {}

/** A test, or one stage of it, across the runs. */
export const MatrixRow = Schema.Struct({
  testId: Schema.String,
  path: Schema.Array(Schema.String),
  variant: Schema.optional(Schema.String),
  kind: TestKind,
  /** Absent on the test's own row. */
  stage: Schema.optional(Schema.String),
  /** The `.mdl` tests it names, on the test's own row; absent for none. */
  flows: Schema.optional(Schema.Array(Schema.String)),
  /** One per run, in the order of `runs`; null when it did not run. */
  cells: Schema.Array(Schema.NullOr(Cell)),
});
export interface MatrixRow extends Schema.Schema.Type<typeof MatrixRow> {}

/** What a metric's numbers mean, so a cell can hold the number alone. */
export const MetricInfo = Metric.mapFields(Struct.pick(['unit', 'direction']));
export interface MetricInfo extends Schema.Schema.Type<typeof MetricInfo> {}

/** Tests against runs; every dashboard view is a projection of it. */
export const Matrix = Schema.Struct({
  /** Oldest first, as columns read. */
  runs: Schema.Array(RunSummary),
  rows: Schema.Array(MatrixRow),
  /** Every metric that appears in a cell. */
  metrics: Schema.Record(Schema.String, MetricInfo),
  readAt: Schema.String,
  truncated: Schema.Boolean,
});
export interface Matrix extends Schema.Schema.Type<typeof Matrix> {}

export const RunList = Schema.Struct({ runs: Schema.Array(RunSummary) });
export interface RunList extends Schema.Schema.Type<typeof RunList> {}

/** A line of history, newest first; it ends early where no report brought the commit before. */
export const CommitList = Schema.Struct({ commits: Schema.Array(Commit) });
export interface CommitList extends Schema.Schema.Type<typeof CommitList> {}

export const RunDetail = Schema.Struct({ run: RunSummary, reports: Schema.Array(RunReport) });
export interface RunDetail extends Schema.Schema.Type<typeof RunDetail> {}

export const HistoryEntry = Schema.Struct({
  run: RunSummary,
  cell: Cell,
  error: Schema.optional(Schema.String),
  stages: Schema.Array(Schema.Struct({ name: Schema.String, cell: Cell })),
});
export interface HistoryEntry extends Schema.Schema.Type<typeof HistoryEntry> {}

/** One test over runs, newest first. */
export const History = Schema.Struct({
  testId: Schema.String,
  path: Schema.Array(Schema.String),
  variant: Schema.optional(Schema.String),
  kind: TestKind,
  entries: Schema.Array(HistoryEntry),
});
export interface History extends Schema.Schema.Type<typeof History> {}

/** What a stored report contributes to its run's summary; kept beside it so listing runs reads no reports. */
export const ReportSummary = Schema.Struct({
  run: Run,
  shard: Schema.optional(Schema.String),
  source: Source,
  machine: Machine,
  counts: Counts,
  scoreSum: Schema.Finite,
  durationMs: Schema.Finite,
});
export interface ReportSummary extends Schema.Schema.Type<typeof ReportSummary> {}

/** One row of the analytical table: a test, or one stage of a test, in one run. */
export type TestRow = {
  report_id: string;
  run_id: string;
  run_name: string;
  trigger: string;
  run_started_at: string;
  commit_hash: string;
  branch: string | null;
  machine_id: string;
  test_id: string;
  path: readonly string[];
  path_key: string;
  variant: string | null;
  kind: TestKind;
  /** Empty on the test's own row. */
  stage: string;
  /** -1 on the test's own row. */
  stage_index: number;
  file: string | null;
  flows: readonly string[];
  status: TestStatus;
  score: number | null;
  duration_ms: number;
  metrics: Metrics;
  error: string | null;
};

const MAX_ROW_ERROR = 300;

export const metricValues = (metrics: Metrics): Record<string, number> =>
  Object.fromEntries(Object.entries(metrics).map(([name, { value }]) => [name, value]));

/** Flattens a report into one row per test and one per stage. */
export const toRows = (report: RunReport): TestRow[] => {
  const { run, source, machine } = report;
  return report.tests.flatMap((test) => {
    const base: TestRow = {
      report_id: report.id,
      run_id: run.id,
      run_name: run.name,
      trigger: run.trigger,
      run_started_at: run.startedAt,
      commit_hash: source.commit,
      branch: source.branch ?? null,
      machine_id: machine.id,
      test_id: testId(test),
      path: test.path,
      path_key: pathKey(test.path),
      variant: test.variant ?? null,
      kind: test.kind,
      stage: '',
      stage_index: -1,
      file: test.file ?? null,
      flows: test.flows ?? [],
      status: test.status,
      score: test.score,
      duration_ms: test.durationMs,
      metrics: test.metrics,
      error: test.error?.message.slice(0, MAX_ROW_ERROR) ?? null,
    };
    return [
      base,
      ...(test.stages ?? []).map((stage, index) => ({
        ...base,
        stage: stage.name,
        stage_index: index,
        status: stage.status,
        score: stage.score ?? null,
        duration_ms: stage.durationMs,
        metrics: stage.metrics,
        error: null,
      })),
    ];
  });
};

export const summarizeReport = ({ run, shard, source, machine, tests }: RunReport): ReportSummary => {
  const counts = { passed: 0, failed: 0, flaky: 0, skipped: 0 };
  let scoreSum = 0;
  let durationMs = 0;
  for (const test of tests) {
    counts[test.status]++;
    durationMs += test.durationMs;
    if (test.status !== 'skipped') {
      scoreSum += test.score;
    }
  }
  return { run, ...(shard ? { shard } : {}), source, machine, counts, scoreSum, durationMs };
};

/** Combines the reports of one run; `undefined` for none. */
export const summarizeRun = (reports: readonly ReportSummary[]): RunSummary | undefined => {
  const sorted = [...reports].sort((left, right) => left.run.startedAt.localeCompare(right.run.startedAt));
  const first = sorted.at(0);
  if (!first) {
    return undefined;
  }
  const counts = { passed: 0, failed: 0, flaky: 0, skipped: 0 };
  const machines = new Map<string, Machine>();
  let scoreSum = 0;
  let durationMs = 0;
  // Re-running a failed CI job repeats its whole part of the run, so only the last attempt at each part counts.
  const attemptOf = ({ run }: ReportSummary) => run.attempt ?? 1;
  const lastAttempt = new Map<string | undefined, number>();
  for (const report of sorted) {
    lastAttempt.set(report.shard, Math.max(attemptOf(report), lastAttempt.get(report.shard) ?? 0));
  }
  for (const report of sorted.filter((report) => attemptOf(report) === lastAttempt.get(report.shard))) {
    counts.passed += report.counts.passed;
    counts.failed += report.counts.failed;
    counts.flaky += report.counts.flaky;
    counts.skipped += report.counts.skipped;
    scoreSum += report.scoreSum;
    durationMs += report.durationMs;
    machines.set(report.machine.id, report.machine);
  }
  const scored = counts.passed + counts.failed + counts.flaky;
  return {
    run: first.run,
    source: first.source,
    machines: [...machines.values()],
    counts,
    ...(scored > 0 ? { score: scoreSum / scored } : {}),
    durationMs,
  };
};

export const toCell = ({ status, score, duration_ms, metrics }: TestRow): Cell => ({
  status,
  ...(score === null ? {} : { score }),
  durationMs: duration_ms,
  metrics: metricValues(metrics),
});

export type BuildMatrixOptions = {
  runs: readonly RunSummary[];
  rows: readonly TestRow[];
  readAt: string;
  truncated?: boolean;
};

/** Pivots rows into tests against runs, each test followed by its stages in order. */
export const buildMatrix = ({ runs, rows, readAt, truncated = false }: BuildMatrixOptions): Matrix => {
  const ordered = [...runs].sort((left, right) => left.run.startedAt.localeCompare(right.run.startedAt));
  const columns = new Map(ordered.map(({ run }, index) => [run.id, index]));
  const byKey = new Map<string, { row: TestRow; cells: (Cell | null)[] }>();
  const metrics: Record<string, MetricInfo> = {};
  for (const row of rows) {
    const column = columns.get(row.run_id);
    if (column === undefined) {
      continue;
    }
    const key = `${row.test_id}/${row.stage}`;
    let entry = byKey.get(key);
    if (!entry) {
      entry = { row, cells: ordered.map(() => null) };
      byKey.set(key, entry);
    }
    entry.cells[column] = toCell(row);
    for (const [name, { unit, direction }] of Object.entries(row.metrics)) {
      metrics[name] ??= { ...(unit ? { unit } : {}), ...(direction ? { direction } : {}) };
    }
  }
  const sorted = [...byKey.values()].sort(
    ({ row: left }, { row: right }) =>
      left.path_key.localeCompare(right.path_key) ||
      (left.variant ?? '').localeCompare(right.variant ?? '') ||
      left.stage_index - right.stage_index,
  );
  return {
    runs: ordered,
    rows: sorted.map(({ row, cells }) => ({
      testId: row.test_id,
      path: row.path,
      ...(row.variant === null ? {} : { variant: row.variant }),
      kind: row.kind,
      ...(row.stage === '' ? {} : { stage: row.stage }),
      ...(row.stage === '' && row.flows.length > 0 ? { flows: row.flows } : {}),
      cells,
    })),
    metrics,
    readAt,
    truncated,
  };
};
