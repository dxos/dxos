//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { existsSync } from 'node:fs';
import path from 'node:path';

import { type Suspects, failureTurn, historyOf, suspectsOf } from '../commits.ts';
import { testId } from '../identity.ts';
import { type History, type RunSummary } from '../matrix.ts';
import * as QaService from '../QaService.ts';
import { type TestKind, type TestResult } from '../report.ts';
import { type TestTotals, type TestTotalsList } from '../totals.ts';

const DAY = 24 * 60 * 60 * 1000;

const CONCURRENCY = 6;

/** The branch that a test was on before any other. */
const MAIN = 'main';

export type ReadOptions = {
  /** Every branch when absent. */
  branch?: string;
  days: number;
  now?: number;
};

export const readTotals = (client: QaService.Reader, { branch, days, now = Date.now() }: ReadOptions) =>
  client.getTestTotals({ since: new Date(now - days * DAY).toISOString(), ...(branch ? { branch } : {}) });

export type Filter = {
  /** Words that the name, the file or a flow must all have. */
  words?: readonly string[];
  kind?: TestKind;
};

export const matches = ({ testId: id, path: names, file, flows, kind }: TestTotals, filter: Filter): boolean => {
  const text = [id, ...names, file, ...(flows ?? [])].join(' ').toLowerCase();
  return (
    (filter.kind === undefined || kind === filter.kind) &&
    (filter.words ?? []).every((word) => text.includes(word.toLowerCase()))
  );
};

/** Tests whose last run failed, the one that failed in most runs first. */
export const failingOf = ({ tests }: TestTotalsList): TestTotals[] =>
  tests
    .filter(({ last }) => last.status === 'failed')
    .sort((left, right) => right.counts.failed - left.counts.failed || left.testId.localeCompare(right.testId));

export const isFlaky = ({ counts, last }: TestTotals): boolean => counts.flaky > 0 && last.status !== 'failed';

export const flakyRate = ({ counts: { passed, failed, flaky } }: TestTotals): number =>
  flaky / Math.max(1, passed + failed + flaky);

export const flakyOf = ({ tests }: TestTotalsList): TestTotals[] =>
  tests.filter(isFlaky).sort((left, right) => flakyRate(right) - flakyRate(left));

/** A test whose file left this checkout has a last result that nothing will ever replace. */
export const isGone = ({ file }: Pick<TestTotals, 'file'>, workspaceRoot: string): boolean =>
  file !== undefined && !existsSync(path.join(workspaceRoot, file));

const TASKS: Partial<Record<TestKind, string>> = {
  unit: 'test',
  browser: 'test-browser',
  storybook: 'test-storybook',
  e2e: 'e2e',
};

/** The harness names a scenario by its file. */
const SCENARIO = /\/scenarios\/perf-(.+)\.spec\.ts$/;

/** What runs the test's file here; undefined for a kind that no one task runs by file. */
export const commandOf = ({ file, kind }: Pick<TestTotals, 'file' | 'kind'>, workspaceRoot: string) => {
  const scenario = kind === 'perf' ? file?.match(SCENARIO)?.[1] : undefined;
  if (scenario) {
    return `pnpm perf run -n 1 --scenario ${scenario}`;
  }
  const task = TASKS[kind];
  if (!file || !task) {
    return undefined;
  }
  let directory = path.dirname(file);
  while (directory !== '.' && !existsSync(path.join(workspaceRoot, directory, 'moon.yml'))) {
    directory = path.dirname(directory);
  }
  return directory === '.'
    ? undefined
    : `moon run ${path.basename(directory)}:${task} -- ${path.relative(directory, file)}`;
};

export type Beginning = {
  /** The first run of the failures that last until now. */
  failedAt: RunSummary;
  /** The last run before it that did not fail. */
  passedAt?: RunSummary;
  suspects?: Suspects;
};

/** The last run on main, before a given one, in which the test did not fail. */
const readPassedOnMain = (client: QaService.Reader, id: string, before: RunSummary) =>
  Effect.map(client.getHistory({ testId: id, branch: MAIN, limit: 100 }), (history) =>
    history?.entries
      .filter(({ cell }) => cell.status === 'passed' || cell.status === 'flaky')
      .map(({ run }) => run)
      .find(({ run }) => run.startedAt < before.run.startedAt),
  );

/** When the latest failures of a test began, and what can have caused them. */
export const readBeginning = (client: QaService.Reader, { testId: id, entries }: History) =>
  Effect.gen(function* () {
    const runs = [...entries].reverse().map(({ run, cell }) => ({ run, status: cell.status }));
    const turn = failureTurn(runs, runs.length - 1);
    if (!turn) {
      return undefined;
    }
    const failedAt = runs[turn.at].run;
    // A new branch has no good run of its own, but the test passed on main before.
    const passedAt = turn.before === undefined ? yield* readPassedOnMain(client, id, failedAt) : runs[turn.before].run;
    const { source } = failedAt;
    const { commits } = yield* client.listCommits({ repository: source.repository, head: source.commit, limit: 500 });
    const suspects = suspectsOf(historyOf([commits]), passedAt?.source, source);
    return { failedAt, ...(passedAt ? { passedAt } : {}), ...(suspects ? { suspects } : {}) } satisfies Beginning;
  });

export type Failure = { test: TestTotals; beginning?: Beginning; command?: string };

/** The tests, each with where its failures began. */
export const readFailures = (
  client: QaService.Reader,
  tests: readonly TestTotals[],
  { branch, workspaceRoot }: Pick<ReadOptions, 'branch'> & { workspaceRoot: string },
) =>
  Effect.forEach(
    tests,
    (test) =>
      Effect.gen(function* () {
        const history = yield* client.getHistory({ testId: test.testId, ...(branch ? { branch } : {}), limit: 100 });
        const beginning = history ? yield* readBeginning(client, history) : undefined;
        const command = commandOf(test, workspaceRoot);
        return { test, ...(beginning ? { beginning } : {}), ...(command ? { command } : {}) } satisfies Failure;
      }),
    { concurrency: CONCURRENCY },
  );

/** A test's results in one run, with the whole error and links to its files. */
export const readResults = (client: QaService.Reader, runId: string, id: string) =>
  Effect.map(client.getRun({ runId }), (detail): TestResult[] =>
    (detail?.reports ?? []).flatMap(({ tests }) => tests.filter((test) => testId(test) === id)),
  );
