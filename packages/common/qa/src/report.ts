//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

export const REPORT_FORMAT = 'qa-report@1';

const Id = Schema.String.check(Schema.isMinLength(1));

/** ISO 8601 with a zone; Basin drops a row with any other time, and says nothing. */
export const Timestamp = Schema.String.check(
  Schema.isPattern(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/),
);

/** `flaky` is a test that failed and then passed in the same run. */
export const TestStatus = Schema.Literals(['passed', 'failed', 'flaky', 'skipped']);
export type TestStatus = Schema.Schema.Type<typeof TestStatus>;

/** `demo` is a recorded walk through the app, which shows a flow and checks nothing by itself. */
export const TestKind = Schema.Literals(['unit', 'browser', 'storybook', 'e2e', 'perf', 'demo']);
export type TestKind = Schema.Schema.Type<typeof TestKind>;

export const Unit = Schema.Literals(['ns', 'µs', 'ms', 'bytes', 'count', 'ops/s', 'ratio']);
export type Unit = Schema.Schema.Type<typeof Unit>;

export const Trigger = Schema.Literals(['ci', 'nightly', 'local']);
export type Trigger = Schema.Schema.Type<typeof Trigger>;

/** One measurement, with the budget that scored it at the time. */
export const Metric = Schema.Struct({
  value: Schema.Finite,
  unit: Schema.optional(Unit),
  /** Which way is better; `lower` when absent. */
  direction: Schema.optional(Schema.Literals(['lower', 'higher'])),
  /** The value that scores 1. */
  target: Schema.optional(Schema.Finite),
  /** The worst expected value, which scores 0.5. */
  limit: Schema.optional(Schema.Finite),
  score: Schema.optional(Schema.Finite),
});
export interface Metric extends Schema.Schema.Type<typeof Metric> {}

/** Metrics by name. The set is open: a reporter adds a metric by writing it. */
export const Metrics = Schema.Record(Schema.String, Metric);
export type Metrics = Schema.Schema.Type<typeof Metrics>;

/** A named part of a test, in order. */
export const Stage = Schema.Struct({
  /** Matches the step of the flow, where there is one. */
  name: Schema.String,
  status: TestStatus,
  /** From the start of the test, which is also where it is in the video. */
  offsetMs: Schema.optional(Schema.Finite),
  durationMs: Schema.Finite,
  score: Schema.optional(Schema.Finite),
  metrics: Metrics,
});
export interface Stage extends Schema.Schema.Type<typeof Stage> {}

export const TestError = Schema.Struct({
  message: Schema.String,
  stack: Schema.optional(Schema.String),
});
export interface TestError extends Schema.Schema.Type<typeof TestError> {}

/** A file a test left behind. Its bytes are uploaded apart from the report. */
export const Artifact = Schema.Struct({
  name: Schema.String,
  kind: Schema.Literals(['video', 'screenshot', 'trace', 'profile', 'log', 'autocue', 'other']),
  contentType: Schema.String,
  sha256: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
  size: Schema.Finite,
  stage: Schema.optional(Schema.String),
  /** Set by the service when a run is read: a signed link that expires. */
  url: Schema.optional(Schema.String),
});
export interface Artifact extends Schema.Schema.Type<typeof Artifact> {}

/** One test in one run. */
export const TestResult = Schema.Struct({
  /** The hierarchical name, outermost first: package, describe blocks, title. */
  path: Schema.Array(Schema.String).check(Schema.isMinLength(1)),
  /** What the same test was repeated over: a browser, a fixture size. */
  variant: Schema.optional(Schema.String),
  kind: TestKind,
  /** Relative to the repository root. */
  file: Schema.optional(Schema.String),
  line: Schema.optional(Schema.Finite),
  /** The `.mdl` tests this automates or shows, as `<spec id>#<test id>`. */
  flows: Schema.optional(Schema.Array(Schema.String)),
  status: TestStatus,
  startedAt: Schema.optional(Schema.String),
  durationMs: Schema.Finite,
  /** 0 to 1; for a test that is not a performance flow, 1 when it passed. */
  score: Schema.Finite,
  metrics: Metrics,
  stages: Schema.optional(Schema.Array(Stage)),
  attempts: Schema.optional(Schema.Finite),
  error: Schema.optional(TestError),
  artifacts: Schema.optional(Schema.Array(Artifact)),
});
export interface TestResult extends Schema.Schema.Type<typeof TestResult> {}

/** One execution of a set of tests; every report of it shares the id. */
export const Run = Schema.Struct({
  id: Id,
  attempt: Schema.optional(Schema.Finite),
  name: Schema.String,
  trigger: Trigger,
  startedAt: Timestamp,
  finishedAt: Schema.optional(Schema.String),
  url: Schema.optional(Schema.String),
});
export interface Run extends Schema.Schema.Type<typeof Run> {}

/** The code that was tested. */
export const Source = Schema.Struct({
  repository: Schema.String,
  commit: Schema.String,
  branch: Schema.optional(Schema.String),
  pullRequest: Schema.optional(Schema.Finite),
  /** The checkout had uncommitted changes, so `commit` does not fully name it. */
  dirty: Schema.optional(Schema.Boolean),
});
export interface Source extends Schema.Schema.Type<typeof Source> {}

/** One change, as its line of history has it. */
export const Commit = Schema.Struct({
  hash: Id,
  /** The commit before it on the line, which for a merge is the branch merged into; absent when not known. */
  parent: Schema.optional(Id),
  title: Schema.String,
  /** A name and never an address, since every reader of the results sees it. */
  author: Schema.String,
  committedAt: Timestamp,
});
export interface Commit extends Schema.Schema.Type<typeof Commit> {}

/** The most commits one report carries; a day of nightly runs is far fewer. */
export const MAX_COMMITS = 200;

/** Where the tests ran; timings from different machines are not comparable. */
export const Machine = Schema.Struct({
  id: Schema.String,
  os: Schema.String,
  arch: Schema.String,
  cpus: Schema.optional(Schema.Finite),
  memoryBytes: Schema.optional(Schema.Finite),
});
export interface Machine extends Schema.Schema.Type<typeof Machine> {}

/** What one process pushes: the results of the tests it ran. */
export const RunReport = Schema.Struct({
  format: Schema.Literal(REPORT_FORMAT),
  id: Id,
  run: Run,
  /** Which part of the run this is, when CI split it over cells. */
  shard: Schema.optional(Schema.String),
  source: Source,
  /** The line of history that ends with `source.commit`, newest first. */
  commits: Schema.optional(Schema.Array(Commit).check(Schema.isMaxLength(MAX_COMMITS))),
  machine: Machine,
  tests: Schema.Array(TestResult),
});
export interface RunReport extends Schema.Schema.Type<typeof RunReport> {}
