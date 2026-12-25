//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type QaClient, QaClientError } from '../client.ts';
import { reportId } from '../identity.ts';
import { buildMatrix, summarizeReport, summarizeRun, toCell, toRows } from '../matrix.ts';
import { type Metric, type Metrics, REPORT_FORMAT, type RunReport, type Stage, type TestResult } from '../report.ts';

const RUNS = 30;
const DAY = 24 * 60 * 60 * 1000;
const LAST_RUN = Date.parse('2026-12-24T02:00:00.000Z');

/** Mulberry32: the same seed gives the same history, so a screenshot is comparable with the last one. */
const makeRandom = (seed: number) => {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
};

type Random = () => number;

const jitter = (random: Random, value: number, spread: number) => value * (1 + (random() - 0.5) * 2 * spread);

/** The budget curve of the perf harness: 1 at the target, 0.5 at the limit, decaying in log space past it. */
const scoreOf = (value: number, target: number, limit: number): number => {
  if (value <= target) {
    return 1;
  }
  const bands = Math.log(value / target) / Math.log(limit / target);
  return Math.max(0.01, 1 / (1 + bands * bands));
};

const metric = (value: number, unit: Metric['unit'], target: number, limit: number): Metric => ({
  value: unit === 'count' || unit === 'bytes' ? Math.round(value) : Math.round(value * 10) / 10,
  unit,
  target,
  limit,
  score: scoreOf(value, target, limit),
});

const geometricMean = (values: readonly number[]): number =>
  values.length === 0 ? 1 : Math.exp(values.reduce((total, value) => total + Math.log(value), 0) / values.length);

type SeedStage = { name: string; wallMs: number; commits: number; heapMb: number; drift?: (index: number) => number };

type SeedFlow = { path: string[]; file: string; flow: string; stages: SeedStage[] };

/** A slow regression: nothing until `from`, then a steady climb to `factor` by the last run. */
const climb = (from: number, factor: number) => (index: number) =>
  index < from ? 1 : 1 + ((factor - 1) * (index - from)) / (RUNS - 1 - from);

/** An improvement that landed in one commit. */
const step = (at: number, factor: number) => (index: number) => (index < at ? 1 : factor);

const FLOWS: SeedFlow[] = [
  {
    path: ['composer-app', 'perf', 'Projects with tasks'],
    file: 'packages/apps/composer-app/src/playwright/perf-projects.spec.ts',
    flow: 'org.dxos.app.composer.perf#QA-1',
    stages: [
      { name: 'boot', wallMs: 2100, commits: 180, heapMb: 92 },
      { name: 'create project', wallMs: 420, commits: 64, heapMb: 98 },
      { name: 'open project', wallMs: 640, commits: 130, heapMb: 118, drift: climb(14, 2.4) },
      { name: 'add tasks', wallMs: 1850, commits: 420, heapMb: 131 },
      { name: 'reload', wallMs: 1700, commits: 150, heapMb: 97 },
    ],
  },
  {
    path: ['composer-app', 'perf', 'Large document'],
    file: 'packages/apps/composer-app/src/playwright/perf-document.spec.ts',
    flow: 'org.dxos.app.composer.perf#QA-2',
    stages: [
      { name: 'boot', wallMs: 2080, commits: 175, heapMb: 90 },
      { name: 'open document', wallMs: 880, commits: 96, heapMb: 140, drift: step(19, 0.55) },
      { name: 'type 500 characters', wallMs: 1300, commits: 510, heapMb: 152 },
    ],
  },
  {
    path: ['assistant-e2e', 'perf', 'Chat turn'],
    file: 'packages/core/compute/assistant-e2e/src/playwright/perf-chat.spec.ts',
    flow: 'org.dxos.plugin.assistant#QA-4',
    stages: [
      { name: 'open chat', wallMs: 520, commits: 88, heapMb: 121 },
      { name: 'send prompt', wallMs: 260, commits: 42, heapMb: 124 },
      { name: 'stream answer', wallMs: 3100, commits: 610, heapMb: 139 },
    ],
  },
];

const flowResult = (flow: SeedFlow, index: number, random: Random): TestResult => {
  let offsetMs = 0;
  const stages = flow.stages.map((seed): Stage => {
    const drift = seed.drift?.(index) ?? 1;
    const durationMs = jitter(random, seed.wallMs * drift, 0.06);
    const metrics: Metrics = {
      cpuMs: metric(durationMs * jitter(random, 0.7, 0.05), 'ms', seed.wallMs * 0.75, seed.wallMs * 1.1),
      reactCommits: metric(
        jitter(random, seed.commits * (drift > 1 ? 1 + (drift - 1) * 0.8 : drift), 0.02),
        'count',
        seed.commits * 1.05,
        seed.commits * 1.4,
      ),
      heapBytes: metric(jitter(random, seed.heapMb * 1e6, 0.03), 'bytes', seed.heapMb * 1.05e6, seed.heapMb * 1.5e6),
      sqliteReads: metric(jitter(random, seed.commits * 6, 0.04), 'count', seed.commits * 6.5, seed.commits * 12),
    };
    const wallScore = scoreOf(durationMs, seed.wallMs * 1.05, seed.wallMs * 1.5);
    const stage: Stage = {
      name: seed.name,
      status: 'passed',
      offsetMs: Math.round(offsetMs),
      durationMs: Math.round(durationMs),
      score: geometricMean([wallScore, ...Object.values(metrics).map(({ score }) => score ?? 1)]),
      metrics,
    };
    offsetMs += durationMs;
    return stage;
  });
  const total = (name: string) => stages.reduce((sum, { metrics }) => sum + metrics[name].value, 0);
  const peak = (name: string) => Math.max(...stages.map(({ metrics }) => metrics[name].value));
  return {
    path: flow.path,
    variant: 'chromium',
    kind: 'perf',
    file: flow.file,
    flows: [flow.flow],
    status: 'passed',
    durationMs: Math.round(offsetMs),
    score: geometricMean(stages.map(({ score }) => score ?? 1)),
    metrics: {
      cpuMs: { value: Math.round(total('cpuMs')), unit: 'ms' },
      reactCommits: { value: total('reactCommits'), unit: 'count' },
      heapBytes: { value: peak('heapBytes'), unit: 'bytes' },
      sqliteReads: { value: total('sqliteReads'), unit: 'count' },
    },
    stages,
  };
};

type Outcome = { status: TestResult['status']; error?: string };

type SeedTest = {
  path: string[];
  file: string;
  kind: 'unit' | 'e2e' | 'storybook';
  durationMs: number;
  variant?: string;
  flow?: string;
  outcome?: (index: number, random: Random) => Outcome;
  /** The first run it exists in. */
  since?: number;
};

const PASSED: Outcome = { status: 'passed' };

const unit = (name: string, file: string, group: string, titles: readonly string[]): SeedTest[] =>
  titles.map((title, index) => ({
    path: [name, group, title],
    file,
    kind: 'unit' as const,
    durationMs: 4 + index * 7,
  }));

const e2e = (group: string, file: string, titles: readonly string[]): SeedTest[] =>
  ['chromium', 'webkit'].flatMap((variant) =>
    titles.map((title, index) => ({
      path: ['composer-e2e', group, title],
      file: `packages/e2e/composer-e2e/src/playwright/${file}`,
      kind: 'e2e' as const,
      variant,
      durationMs: 3800 + index * 1400,
    })),
  );

const TESTS: SeedTest[] = [
  ...unit('@dxos/echo', 'packages/core/echo/echo/src/Query.test.ts', 'Query', [
    'filters by type',
    'orders by property',
    'follows references',
    'limits results',
  ]),
  ...unit('@dxos/echo', 'packages/core/echo/echo/src/Obj.test.ts', 'Obj', [
    'creates an object',
    'keeps metadata',
    'clones deeply',
  ]),
  {
    path: ['@dxos/echo-client', 'Replication', 'syncs two peers after a partition'],
    file: 'packages/core/echo/echo-client/src/replication.test.ts',
    kind: 'unit',
    durationMs: 1450,
    outcome: (_, random) => (random() < 0.22 ? { status: 'flaky' } : PASSED),
  },
  {
    path: ['@dxos/echo-client', 'Replication', 'resumes from a stored cursor'],
    file: 'packages/core/echo/echo-client/src/replication.test.ts',
    kind: 'unit',
    durationMs: 620,
    outcome: (index) =>
      index >= 9 && index <= 13
        ? { status: 'failed', error: 'AssertionError: expected cursor 41 to be 42\n  at replication.test.ts:118:22' }
        : PASSED,
  },
  {
    path: ['@dxos/echo-client', 'Replication', 'drops messages from a removed peer'],
    file: 'packages/core/echo/echo-client/src/replication.test.ts',
    kind: 'unit',
    durationMs: 310,
    since: 17,
  },
  {
    path: ['@dxos/echo-client', 'Index', 'rebuilds after a schema change'],
    file: 'packages/core/echo/echo-client/src/index.test.ts',
    kind: 'unit',
    durationMs: 90,
    outcome: () => ({ status: 'skipped' }),
  },
  ...['Primary', 'Disabled', 'With icon'].map((title, index) => ({
    path: ['@dxos/react-ui', 'Button', title],
    file: 'packages/ui/react-ui/src/components/Button/Button.stories.tsx',
    kind: 'storybook' as const,
    variant: 'chromium',
    durationMs: 210 + index * 40,
  })),
  ...e2e('Basic', 'basic.spec.ts', ['creates an identity', 'creates a space', 'reloads into the same space']),
  ...e2e('Collaboration', 'collaboration.spec.ts', ['joins by invitation', 'sees the other cursor']),
  ...e2e('Comments', 'comments.spec.ts', ['adds a comment', 'resolves a thread']),
  {
    path: ['composer-e2e', 'Inbox', 'sends a reply'],
    file: 'packages/e2e/composer-e2e/src/playwright/inbox.spec.ts',
    kind: 'e2e',
    variant: 'webkit',
    durationMs: 7200,
    flow: 'org.dxos.plugin.inbox#QA-3',
    outcome: (index) =>
      index >= 26
        ? { status: 'failed', error: "TimeoutError: locator('[data-testid=inbox.send]') was not visible after 5000ms" }
        : PASSED,
  },
];

const testResult = (test: SeedTest, index: number, random: Random): TestResult => {
  const { status, error } = test.outcome?.(index, random) ?? PASSED;
  return {
    path: test.path,
    ...(test.variant ? { variant: test.variant } : {}),
    kind: test.kind,
    file: test.file,
    ...(test.flow ? { flows: [test.flow] } : {}),
    status,
    durationMs: status === 'skipped' ? 0 : Math.round(jitter(random, test.durationMs, 0.18) * 10) / 10,
    score: status === 'passed' || status === 'flaky' ? 1 : 0,
    metrics: {},
    ...(status === 'flaky' ? { attempts: 2 } : {}),
    ...(error ? { error: { message: error } } : {}),
  };
};

/** The run in which the performance job did not report, so its cells are empty. */
const RUN_WITHOUT_PERF = 21;

const CI_MACHINE = { id: 'ubuntu-24.04', os: 'linux', arch: 'x64', cpus: 4, memoryBytes: 16e9 };

/**
 * Thirty nightly runs, two reports each: a test that broke and was fixed, one that is broken now, a flaky one, a slow
 * regression, an improvement, a test added midway and a run that is missing a suite.
 */
export const seedReports = (): RunReport[] => {
  const random = makeRandom(20261224);
  return Array.from({ length: RUNS }, (_, index) => index).flatMap((index) => {
    const startedAt = new Date(LAST_RUN - (RUNS - 1 - index) * DAY).toISOString();
    const runId = String(20380000000 + index * 7919);
    const run = {
      id: runId,
      attempt: 1,
      name: 'Nightly',
      trigger: 'nightly' as const,
      startedAt,
      url: `https://github.com/dxos/dxos/actions/runs/${runId}`,
    };
    const source = {
      repository: 'dxos/dxos',
      commit: Array.from({ length: 40 }, () => Math.floor(random() * 16).toString(16)).join(''),
      branch: 'main',
    };
    const report = (shard: string, tests: TestResult[]): RunReport => ({
      format: REPORT_FORMAT,
      id: reportId({ runId, attempt: 1, shard }),
      run,
      shard,
      source,
      machine: CI_MACHINE,
      tests,
    });
    const tests = TESTS.filter(({ since = 0 }) => index >= since).map((test) => testResult(test, index, random));
    const flows = FLOWS.map((flow) => flowResult(flow, index, random));
    return [report('tests', tests), ...(index === RUN_WITHOUT_PERF ? [] : [report('perf', flows)])];
  });
};

/** A client that answers from reports in memory, through the same projections the service uses. */
export const makeMemoryClient = (reports: readonly RunReport[]): QaClient => {
  const byRun = Map.groupBy(reports, ({ run }) => run.id);
  const runs = [...byRun.values()]
    .flatMap((group) => summarizeRun(group.map(summarizeReport)) ?? [])
    .sort((left, right) => right.run.startedAt.localeCompare(left.run.startedAt));
  const rows = reports.flatMap(toRows);

  const select = ({ branch, name, limit }: { branch?: string; name?: string; limit: number }) =>
    runs
      .filter(({ run, source }) => (!branch || source.branch === branch) && (!name || run.name === name))
      .slice(0, limit);

  return {
    listRuns: ({ limit = 50, ...query } = {}) => Effect.succeed({ runs: select({ ...query, limit }) }),
    getRun: (runId) => {
      const run = runs.find(({ run }) => run.id === runId);
      return run
        ? Effect.succeed({ run, reports: byRun.get(runId) ?? [] })
        : Effect.fail(new QaClientError({ message: `No run ${runId}.`, status: 404 }));
    },
    getMatrix: ({ kind, prefix = [], runs: limit = 30, ...query } = {}) =>
      Effect.succeed(
        buildMatrix({
          runs: select({ ...query, limit }),
          rows: rows.filter(
            (row) => (!kind || row.kind === kind) && prefix.every((segment, index) => row.path[index] === segment),
          ),
          readAt: new Date(LAST_RUN).toISOString(),
        }),
      ),
    getHistory: (id, { limit = 50, branch } = {}) => {
      const own = rows.filter(({ test_id }) => test_id === id);
      const first = own.at(0);
      if (!first) {
        return Effect.fail(new QaClientError({ message: `No test ${id}.`, status: 404 }));
      }
      return Effect.succeed({
        testId: id,
        path: first.path,
        ...(first.variant === null ? {} : { variant: first.variant }),
        kind: first.kind,
        entries: select({ branch, limit: runs.length })
          .flatMap((run) => {
            const ofRun = own.filter(({ run_id }) => run_id === run.run.id);
            const test = ofRun.find(({ stage }) => stage === '');
            return test
              ? [
                  {
                    run,
                    cell: toCell(test),
                    ...(test.error === null ? {} : { error: test.error }),
                    stages: ofRun
                      .filter(({ stage }) => stage !== '')
                      .map((row) => ({ name: row.stage, cell: toCell(row) })),
                  },
                ]
              : [];
          })
          .slice(0, limit),
      });
    },
  };
};
