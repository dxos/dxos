//
// Copyright 2026 DXOS.org
//

import { type Metric, type Stage, type TestResult, type TestStatus, type Unit } from '../report.ts';

// eslint-disable-next-line no-control-regex
const ANSI = /\u001B\[[0-9;]*m/g;

const MAX_ERROR = 4_000;

/** Runners color failure messages even when they write to a file. */
export const cleanError = (message: string): string => message.replace(ANSI, '').slice(0, MAX_ERROR);

/** A test that is not a performance flow scores 1 when it passed in the end. */
export const binaryScore = (status: TestStatus): number => (status === 'passed' || status === 'flaky' ? 1 : 0);

//
// Playwright. The slice of its JSON report this reads; `@playwright/test` does not export the serialized shape.
//

type PlaywrightAttachment = { name: string; contentType: string; path?: string };

type PlaywrightAttempt = {
  duration?: number;
  startTime?: string;
  error?: { message?: string; stack?: string };
  attachments?: PlaywrightAttachment[];
};

type PlaywrightTest = { projectName?: string; status?: string; results?: PlaywrightAttempt[] };

type PlaywrightSpec = { title: string; file?: string; line?: number; tags?: string[]; tests?: PlaywrightTest[] };

type PlaywrightSuite = { title?: string; file?: string; specs?: PlaywrightSpec[]; suites?: PlaywrightSuite[] };

export type PlaywrightReport = { suites?: PlaywrightSuite[] };

/** A result with the files it left on disk, which are hashed and uploaded when it is pushed. */
export type LocalResult = { result: TestResult; files: PlaywrightAttachment[] };

/** An unknown status counts as a failure: a silent drop would look like the suite shrinking. */
const playwrightStatus = (status: string | undefined): TestStatus => {
  switch (status) {
    case 'expected':
      return 'passed';
    case 'flaky':
      return 'flaky';
    case 'skipped':
      return 'skipped';
    default:
      return 'failed';
  }
};

const FLOW_TAG = /^@?(?:[a-z-]+:)?QA-\d+$/;

const walk = function* (
  suites: readonly PlaywrightSuite[],
  trail: readonly string[],
): Generator<[PlaywrightSpec, readonly string[]]> {
  for (const suite of suites) {
    // The top suite of a report is the file; only the describe blocks under it belong in the name.
    const isFile = suite.file !== undefined && suite.title === suite.file;
    const next = isFile || !suite.title ? trail : [...trail, suite.title];
    for (const spec of suite.specs ?? []) {
      yield [spec, next];
    }
    yield* walk(suite.suites ?? [], next);
  }
};

/** One result per test and browser. */
export const fromPlaywright = (report: PlaywrightReport, packageName: string): LocalResult[] =>
  [...walk(report.suites ?? [], [])].flatMap(([spec, trail]) =>
    (spec.tests ?? []).map((test): LocalResult => {
      const status = playwrightStatus(test.status);
      const attempts = test.results ?? [];
      const last = attempts.at(-1);
      const flows = (spec.tags ?? []).filter((tag) => FLOW_TAG.test(tag)).map((tag) => tag.replace(/^@/, ''));
      const failure = attempts.findLast(({ error }) => error?.message)?.error;
      return {
        result: {
          path: [packageName, ...trail, spec.title],
          ...(test.projectName ? { variant: test.projectName } : {}),
          kind: 'e2e',
          ...(spec.file ? { file: spec.file } : {}),
          ...(spec.line === undefined ? {} : { line: spec.line }),
          ...(flows.length > 0 ? { flows } : {}),
          status,
          ...(last?.startTime ? { startedAt: last.startTime } : {}),
          durationMs: last?.duration ?? 0,
          score: binaryScore(status),
          metrics: {},
          ...(attempts.length > 1 ? { attempts: attempts.length } : {}),
          ...(failure?.message ? { error: { message: cleanError(failure.message) } } : {}),
        },
        files: attempts.flatMap(({ attachments }) => attachments ?? []).filter(({ path }) => path !== undefined),
      };
    }),
  );

//
// Performance flows, from the score events `scoreStageRun` writes for each suite.
//

/** One line of `test-results/perf-score/<suite>.events.ndjson`. */
export type ScoreEvent = { properties: Record<string, string | number | boolean | null> };

const UNITS: readonly Unit[] = ['ns', 'µs', 'ms', 'bytes', 'count', 'ops/s', 'ratio'];

const numberAt = (event: ScoreEvent, key: string): number | undefined => {
  const value = event.properties[key];
  return typeof value === 'number' ? value : undefined;
};

const geometricMean = (values: readonly number[]): number =>
  values.length === 0 ? 1 : Math.exp(values.reduce((total, value) => total + Math.log(value), 0) / values.length);

/** The metric that is a stage's own duration. */
const WALL = 'wall';

/** The prefix of a metric read over the whole flow, not in one stage. */
const WHOLE_RUN = 'run';

type Reading = { fixture: string; metric: string; stage: string; score: number; value?: Metric };

/** Metric ids read `[<fixture> > ]<metric> > <stage>`, or `run > <metric>` for the whole flow. */
const toReading = (event: ScoreEvent): Reading | undefined => {
  const { metric: id, unit: rawUnit, direction } = event.properties;
  if (typeof id !== 'string') {
    return undefined;
  }
  const segments = id.split(' > ');
  const subject = segments.at(-1);
  const head = segments.at(-2);
  if (subject === undefined || head === undefined) {
    return undefined;
  }
  const score = numberAt(event, 'score') ?? 0;
  const value = numberAt(event, 'value');
  const target = numberAt(event, 'target');
  const limit = numberAt(event, 'limit');
  const unit = UNITS.find((candidate) => candidate === rawUnit);
  return {
    fixture: segments.slice(0, -2).join(' > '),
    ...(head === WHOLE_RUN ? { metric: subject, stage: '' } : { metric: head, stage: subject }),
    score,
    // A budgeted metric nothing measured has no value: its stage never completed.
    ...(value === undefined
      ? {}
      : {
          value: {
            value,
            ...(unit ? { unit } : {}),
            ...(direction === 'higher' ? { direction } : {}),
            ...(target === undefined ? {} : { target }),
            ...(limit === undefined ? {} : { limit }),
            score,
          },
        }),
  };
};

const toMetrics = (readings: readonly Reading[]) =>
  Object.fromEntries(readings.flatMap(({ metric, value }) => (value ? [[metric, value] as const] : [])));

/** One result per suite and fixture, with a stage for each stage of the flow. */
export const fromScoreEvents = (events: readonly ScoreEvent[]): TestResult[] => {
  const metrics = events.filter(({ properties }) => properties.kind === 'metric');
  const first = metrics.at(0)?.properties;
  if (!first) {
    return [];
  }
  const suite = String(first.suite ?? 'perf');
  const flow = String(first.flow ?? suite);
  const overall = events.find(({ properties }) => properties.kind === 'overall');
  const readings = metrics.flatMap((event) => toReading(event) ?? []);
  const fixtures = Map.groupBy(readings, ({ fixture }) => fixture);

  return [...fixtures].map(([fixture, own]): TestResult => {
    const byStage = Map.groupBy(
      own.filter(({ stage }) => stage !== ''),
      ({ stage }) => stage,
    );
    const stages = [...byStage].map(([name, members]): Stage => {
      const measured = members.filter(({ metric }) => metric !== WALL);
      const wall = members.find(({ metric }) => metric === WALL)?.value;
      return {
        name,
        status: members.some(({ value }) => value !== undefined) ? 'passed' : 'failed',
        durationMs: wall?.value ?? 0,
        score: geometricMean(members.map(({ score }) => score)),
        // Kept as a metric as well, since only a metric carries its budget.
        metrics: { ...(wall ? { [WALL]: wall } : {}), ...toMetrics(measured) },
      };
    });
    const variant = fixture || (typeof first.scale === 'string' ? first.scale : undefined);
    const status = stages.some((stage) => stage.status === 'failed') ? 'failed' : 'passed';
    // The suite's overall score covers every fixture, so it is this result's only when there is one.
    const suiteScore = fixtures.size === 1 && overall ? numberAt(overall, 'score') : undefined;
    return {
      path: [suite, 'perf', flow],
      ...(variant ? { variant } : {}),
      kind: 'perf',
      status,
      durationMs: stages.reduce((total, { durationMs }) => total + durationMs, 0),
      score: suiteScore ?? geometricMean(own.map(({ score }) => score)),
      metrics: toMetrics(own.filter(({ stage }) => stage === '')),
      stages,
    };
  });
};

//
// Benchmarks, from the score events of `echo-client-e2e`. Each is a test of its own: it has a time per call and no stages.
//

const MILLISECONDS: Partial<Record<Unit, number>> = { ns: 1e-6, µs: 1e-3, ms: 1 };

/** One result per benchmark; its id reads `<describe block> > <title>`. */
export const fromBenchEvents = (events: readonly ScoreEvent[], packageName: string): TestResult[] =>
  events.flatMap((event): TestResult[] => {
    const { kind, metric: id, unit: rawUnit, direction } = event.properties;
    if (kind !== 'metric' || typeof id !== 'string') {
      return [];
    }
    const score = numberAt(event, 'score') ?? 0;
    const value = numberAt(event, 'value');
    const target = numberAt(event, 'target');
    const limit = numberAt(event, 'limit');
    const unit = UNITS.find((candidate) => candidate === rawUnit);
    return [
      {
        path: [packageName, 'bench', ...id.split(' > ')],
        kind: 'perf',
        status: value === undefined ? 'failed' : 'passed',
        durationMs: (value ?? 0) * ((unit && MILLISECONDS[unit]) ?? 0),
        score,
        metrics:
          value === undefined
            ? {}
            : {
                perCall: {
                  value,
                  ...(unit ? { unit } : {}),
                  ...(direction === 'higher' ? { direction } : {}),
                  ...(target === undefined ? {} : { target }),
                  ...(limit === undefined ? {} : { limit }),
                  score,
                },
              },
      },
    ];
  });
