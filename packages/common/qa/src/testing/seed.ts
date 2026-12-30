//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { CURRENT_DAYS, countCurrent, lastResults } from '../current.ts';
import { type Demo, takePage } from '../demos.ts';
import { reportId } from '../identity.ts';
import { buildMatrix, summarizeReport, summarizeRun, toCell, toRows } from '../matrix.ts';
import type * as QaService from '../QaService.ts';
import {
  type Commit,
  MAX_COMMITS,
  type Metric,
  type Metrics,
  REPORT_FORMAT,
  type RunReport,
  type Stage,
  type TestResult,
} from '../report.ts';
import { MAX_TEST_TOTALS, totalTests } from '../totals.ts';

const RUNS = 30;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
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
    path: ['@dxos/composer-app', 'Projects with tasks'],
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
    path: ['@dxos/composer-app', 'Large document'],
    file: 'packages/apps/composer-app/src/playwright/perf-document.spec.ts',
    flow: 'org.dxos.app.composer.perf#QA-2',
    stages: [
      { name: 'boot', wallMs: 2080, commits: 175, heapMb: 90 },
      { name: 'open document', wallMs: 880, commits: 96, heapMb: 140, drift: step(19, 0.55) },
      { name: 'type 500 characters', wallMs: 1300, commits: 510, heapMb: 152 },
    ],
  },
  {
    path: ['@dxos/assistant-e2e', 'Chat turn'],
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
      path: ['@dxos/composer-e2e', group, title],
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
    path: ['@dxos/composer-e2e', 'Inbox', 'sends a reply'],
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

/** A recorded walk through a flow that no test automates, uploaded after the last nightly by the person who made it. */
export const seedDemo = (reports: readonly RunReport[]): RunReport => {
  const startedAt = new Date(LAST_RUN + 9 * 60 * 60 * 1000).toISOString();
  const chapters = [
    { name: 'Create a plan', durationMs: 6_200 },
    { name: 'Run the cases', durationMs: 11_400 },
    { name: 'Read the results', durationMs: 4_900 },
  ];
  let offsetMs = 0;
  return {
    format: REPORT_FORMAT,
    id: reportId({ runId: 'demo-qa' }),
    run: { id: 'demo-qa', name: 'Demo', trigger: 'local', startedAt, url: 'https://dx.pub/demo/2026-12-24-qa/' },
    source: reports[reports.length - 1].source,
    machine: CI_MACHINE,
    tests: [
      {
        path: ['@dxos/plugin-qa', 'Work through a test plan'],
        kind: 'demo',
        flows: ['org.dxos.plugin.qa#QA-1'],
        status: 'passed',
        startedAt,
        durationMs: chapters.reduce((total, { durationMs }) => total + durationMs, 0),
        score: 1,
        metrics: {},
        stages: chapters.map(({ name, durationMs }): Stage => {
          const stage: Stage = { name, status: 'passed', offsetMs, durationMs, metrics: {} };
          offsetMs += durationMs;
          return stage;
        }),
      },
    ],
  };
};

type SeedDemo = {
  id: string;
  path: string[];
  flow: string;
  /** Hours after the last nightly run. */
  hoursAfter: number;
  chapters: [name: string, seconds: number][];
};

const DEMOS: SeedDemo[] = [
  {
    id: 'inbox',
    path: ['@dxos/plugin-inbox', 'Answer a message with a draft'],
    flow: 'org.dxos.plugin.inbox#QA-3',
    hoursAfter: -20,
    chapters: [
      ['Open the message', 3.1],
      ['Ask for a draft', 14.8],
      ['Edit the draft', 9.5],
      ['Send it', 2.7],
    ],
  },
  {
    id: 'projects',
    path: ['@dxos/plugin-projects', 'Plan a launch together'],
    flow: 'org.dxos.plugin.projects#QA-2',
    hoursAfter: -4 * 24,
    chapters: [
      ['Create the project', 5.4],
      ['Invite a guest', 21.2],
      ['Assign the tasks', 33.6],
      ['Follow the guest', 18.3],
      ['Close the project', 6.1],
    ],
  },
  {
    id: 'sketch',
    path: ['@dxos/plugin-sketch', 'Draw a diagram'],
    flow: 'org.dxos.plugin.sketch#QA-1',
    hoursAfter: -17 * 24,
    chapters: [['Draw two boxes', 7.9]],
  },
];

/** Recorded walks through several flows, newest first: that of `seedDemo` and older ones, of other lengths. */
export const seedDemos = (reports: readonly RunReport[]): RunReport[] => {
  const newest = seedDemo(reports);
  return [
    newest,
    ...DEMOS.map(({ id, path, flow, hoursAfter, chapters }): RunReport => {
      const startedAt = new Date(LAST_RUN + hoursAfter * HOUR).toISOString();
      let offsetMs = 0;
      const stages = chapters.map(([name, seconds]): Stage => {
        const stage: Stage = { name, status: 'passed', offsetMs, durationMs: seconds * 1000, metrics: {} };
        offsetMs += stage.durationMs;
        return stage;
      });
      const [test] = newest.tests;
      return {
        ...newest,
        id: reportId({ runId: `demo-${id}` }),
        run: {
          ...newest.run,
          id: `demo-${id}`,
          startedAt,
          url: `https://dx.pub/demo/${startedAt.slice(0, 10)}-${id}/`,
        },
        tests: [{ ...test, path, flows: [flow], startedAt, durationMs: offsetMs, stages }],
      };
    }),
  ];
};

/** The run in which the performance job did not report, so its cells are empty. */
const RUN_WITHOUT_PERF = 21;

const CI_MACHINE = { id: 'ubuntu-24.04', os: 'linux', arch: 'x64', cpus: 4, memoryBytes: 16e9 };

/** What landed between two nightly runs, oldest first; the last title is the commit the run tested. */
const CHANGES: readonly (readonly [title: string, author: string])[] = [
  ['echo: index references while an object loads', 'Ada Moss'],
  ['plugin-inbox: keep the draft when a message is sent', 'Ben Okafor'],
  ['react-ui: one focus ring for every list', 'Chen Wei'],
  ['client: retry a lost websocket sooner', 'Ada Moss'],
  ['composer-app: load plugins in parallel', 'Dana Ruiz'],
  ['echo-client: batch updates from one peer', 'Ben Okafor'],
  ['docs: how to write a query', 'Chen Wei'],
];
const COMMITS_PER_RUN = 4;

const makeHash = (random: Random) => Array.from({ length: 40 }, () => Math.floor(random() * 16).toString(16)).join('');

/** The commits up to each run's own, newest first. */
const seedCommits = (heads: readonly { hash: string; startedAt: number }[]): Commit[] => {
  // Its own generator, so that a change to the history leaves the measured values as they were.
  const random = makeRandom(7);
  const line: Commit[] = [];
  for (const { hash, startedAt } of heads) {
    for (let index = 0; index < COMMITS_PER_RUN; index++) {
      const [title, author] = CHANGES[line.length % CHANGES.length];
      line.push({
        hash: index === COMMITS_PER_RUN - 1 ? hash : makeHash(random),
        ...(line.length ? { parent: line[line.length - 1].hash } : {}),
        title: `${title} (#${12000 + line.length})`,
        author,
        committedAt: new Date(startedAt - (COMMITS_PER_RUN - index) * 3 * HOUR).toISOString(),
      });
    }
  }
  return line.reverse();
};

/**
 * Thirty nightly runs, two reports each: a test that broke and was fixed, one that is broken now, a flaky one, a slow
 * regression, an improvement, a test added midway and a run that is missing a suite.
 */
export const seedReports = (): RunReport[] => {
  const random = makeRandom(20261224);
  const reports = Array.from({ length: RUNS }, (_, index) => index).flatMap((index) => {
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
      commit: makeHash(random),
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
  const heads = new Map(reports.map(({ run, source }) => [source.commit, Date.parse(run.startedAt)]));
  const line = seedCommits([...heads].map(([hash, startedAt]) => ({ hash, startedAt })));
  return reports.map((report) => {
    const from = line.findIndex(({ hash }) => hash === report.source.commit);
    return { ...report, commits: line.slice(from, from + MAX_COMMITS) };
  });
};

/** A client that answers from reports in memory, through the same projections the service uses. */
export const makeMemoryClient = (reports: readonly RunReport[]): QaService.Reader => {
  const byRun = Map.groupBy(reports, ({ run }) => run.id);
  const runs = [...byRun.values()]
    .flatMap((group) => summarizeRun(group.map(summarizeReport)) ?? [])
    .sort((left, right) => right.run.startedAt.localeCompare(left.run.startedAt));
  const rows = reports.flatMap(toRows);
  const commits = new Map(reports.flatMap(({ commits = [] }) => commits).map((commit) => [commit.hash, commit]));

  const select = ({ branch, name, limit }: { branch?: string; name?: string; limit: number }) =>
    runs
      .filter(({ run, source }) => (!branch || source.branch === branch) && (!name || run.name === name))
      .slice(0, limit);

  return {
    listRuns: ({ limit = 50, trigger, ...query }) =>
      Effect.succeed({
        runs: select({ ...query, limit: runs.length })
          .filter(({ run }) => !trigger || run.trigger === trigger)
          .slice(0, limit),
      }),
    getRun: ({ runId }) => {
      const run = runs.find(({ run }) => run.id === runId);
      return Effect.succeed(run ? { run, reports: byRun.get(runId) ?? [] } : null);
    },
    getMatrix: ({ kind, prefix = [], runs: limit = 30, ...query }) =>
      Effect.succeed(
        buildMatrix({
          runs: select({ ...query, limit }),
          rows: rows.filter(
            (row) => (!kind || row.kind === kind) && prefix.every((segment, index) => row.path[index] === segment),
          ),
          readAt: new Date(LAST_RUN).toISOString(),
        }),
      ),
    getTestTotals: ({ since, branch }) =>
      Effect.sync(() => {
        const from = new Date(since).toISOString();
        const tests = totalTests(
          rows.filter((row) => row.run_started_at >= from && (branch === undefined || row.branch === branch)),
        );
        return {
          tests: tests.slice(0, MAX_TEST_TOTALS),
          since,
          readAt: new Date(LAST_RUN).toISOString(),
          truncated: tests.length > MAX_TEST_TOTALS,
        };
      }),
    getCurrentCounts: ({ branch, days = CURRENT_DAYS }) =>
      Effect.sync(() => {
        const from = new Date(LAST_RUN - days * DAY).toISOString();
        const recent = rows.filter(
          (row) => row.run_started_at > from && (branch === undefined || row.branch === branch),
        );
        return {
          ...countCurrent(lastResults(recent)),
          days,
          readAt: new Date(LAST_RUN).toISOString(),
          truncated: false,
        };
      }),
    listDemos: ({ limit = 50, before }) =>
      Effect.sync(() => {
        const demos = runs.flatMap((run) =>
          (byRun.get(run.run.id) ?? [])
            .flatMap(({ tests }) => tests)
            .flatMap((test): Demo[] => (test.kind === 'demo' ? [{ run, test }] : [])),
        );
        const earlier = demos.filter(
          ({ run }) => before === undefined || Date.parse(run.run.startedAt) < Date.parse(before),
        );
        return { demos: takePage(earlier, limit, ({ run }) => run.run.startedAt) };
      }),
    listCommits: ({ head, limit = 100 }) =>
      Effect.sync(() => {
        const line: Commit[] = [];
        for (let next = commits.get(head); next && line.length < limit;) {
          line.push(next);
          next = next.parent === undefined ? undefined : commits.get(next.parent);
        }
        return { commits: line };
      }),
    getHistory: ({ testId: id, limit = 50, branch }) => {
      const own = rows.filter(({ test_id }) => test_id === id);
      const first = own.at(0);
      if (!first) {
        return Effect.succeed(null);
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
