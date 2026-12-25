//
// Copyright 2026 DXOS.org
//

import { type Counts, type TestTotals, automationKey, entryKey } from '@dxos/qa';

/** Totals by the ways that a file can name a test. */
export type TotalsIndex = {
  /** By `automationKey`; a test that runs in several browsers has one record for each. */
  byName: ReadonlyMap<string, readonly TestTotals[]>;
  byFlow: ReadonlyMap<string, readonly TestTotals[]>;
  packages: ReadonlySet<string>;
  /** The files of performance flows, whose results have the flow's name and not that of the test that drives it. */
  perfFiles: ReadonlySet<string>;
};

export const indexTotals = (tests: readonly TestTotals[]): TotalsIndex => {
  const byFlow = new Map<string, TestTotals[]>();
  for (const test of tests) {
    for (const flow of test.flows ?? []) {
      byFlow.set(flow, [...(byFlow.get(flow) ?? []), test]);
    }
  }
  return {
    byName: Map.groupBy(tests, ({ path }) => automationKey(path)),
    byFlow,
    packages: new Set(tests.map(({ path }) => path[0])),
    perfFiles: new Set(tests.flatMap(({ kind, file }) => (kind === 'perf' && file ? [file] : []))),
  };
};

/** By name, then browser, so that a list keeps its order from one read to the next. */
const inOrder = (tests: readonly TestTotals[]): TestTotals[] => {
  const nameOf = ({ path, variant }: TestTotals) => [...path, variant ?? ''].join('\n');
  return [...tests].sort((left, right) => nameOf(left).localeCompare(nameOf(right)));
};

export type TestQuery = { packageName: string; titles: readonly string[]; story: boolean };

/** The results of one test of the source, one for each browser it ran in. A demo is not a result. */
export const resultsOfTest = (index: TotalsIndex, { packageName, titles, story }: TestQuery): TestTotals[] =>
  inOrder(
    (index.byName.get(automationKey([packageName, ...titles])) ?? []).filter(
      ({ kind }) => kind !== 'demo' && (kind === 'storybook') === story,
    ),
  );

export type FlowResults = {
  tests: TestTotals[];
  demos: TestTotals[];
  /** The entries of its `automated:` that have no result. */
  notRun: string[];
};

/** The results of the tests a flow lists, and of those that name the flow themselves. */
export const resultsOfFlow = (index: TotalsIndex, id: string, automated: readonly string[]): FlowResults => {
  const listed = automated.map((entry) => ({ entry, found: index.byName.get(entryKey(entry)) ?? [] }));
  const linked = [
    ...new Map(
      [...listed.flatMap(({ found }) => found), ...(index.byFlow.get(id) ?? [])].map((test) => [test.testId, test]),
    ).values(),
  ];
  return {
    tests: inOrder(linked.filter(({ kind }) => kind !== 'demo')),
    demos: inOrder(linked.filter(({ kind }) => kind === 'demo')),
    notRun: listed.flatMap(({ entry, found }) => (found.length === 0 ? [entry] : [])),
  };
};

/** `failing` is what the last run says, and `flaky` is what any of the runs says. */
export type State = 'failing' | 'flaky' | 'passing' | 'skipped';

export type Summary = {
  state: State;
  counts: Counts;
  /** Without those that skipped it. */
  runs: number;
  /** Of the runs, those it passed in, at the first try or a later one. */
  successRate: number;
  flakyRate: number;
  /** The mean over the tests, each weighted by its runs. */
  durationMs?: number;
  last: TestTotals['last'];
};

const isScored = ({ last }: TestTotals): boolean => last.status !== 'skipped';

/** Several results as one; undefined for none. */
export const summarize = (tests: readonly TestTotals[]): Summary | undefined => {
  if (tests.length === 0) {
    return undefined;
  }
  const sum = (status: keyof Counts) => tests.reduce((total, { counts }) => total + counts[status], 0);
  const counts = { passed: sum('passed'), failed: sum('failed'), flaky: sum('flaky'), skipped: sum('skipped') };
  const runs = counts.passed + counts.failed + counts.flaky;
  const timed = tests.flatMap(({ counts: { passed, failed, flaky }, durationMs }) =>
    durationMs === undefined ? [] : [{ weight: passed + failed + flaky, durationMs }],
  );
  // A browser that skips the test says nothing about it when another one ran it.
  const [last] = (tests.some(isScored) ? tests.filter(isScored) : [...tests])
    .map(({ last }) => last)
    .sort(
      (left, right) =>
        Date.parse(right.startedAt) - Date.parse(left.startedAt) ||
        Number(right.status === 'failed') - Number(left.status === 'failed'),
    );
  const failing = tests.some(({ last }) => last.status === 'failed');
  return {
    state: failing ? 'failing' : counts.flaky > 0 ? 'flaky' : last.status === 'skipped' ? 'skipped' : 'passing',
    counts,
    runs,
    successRate: runs === 0 ? 0 : (counts.passed + counts.flaky) / runs,
    flakyRate: runs === 0 ? 0 : counts.flaky / runs,
    ...(runs === 0
      ? {}
      : { durationMs: timed.reduce((total, { weight, durationMs }) => total + weight * durationMs, 0) / runs }),
    last,
  };
};
