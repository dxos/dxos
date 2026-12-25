//
// Copyright 2026 DXOS.org
//

import { type Cell, type Matrix } from '@dxos/qa';

import {
  type DashboardView,
  type Measure,
  type ResultNode,
  type Trend,
  type Turn,
  filterTree,
  infoOf,
  metricNames,
  trendOf,
  turnAt,
  turnOf,
  valueOf,
  viewTree,
} from '#model';

/** The runs that count as "lately": how long a fix stays news, and how long a test may go missing. */
const RECENT = 5;

/** A single flake is forgotten after this many runs, so an old one does not hold a line forever. */
const FLAKY_WINDOW = 14;

/** Below this a change of duration costs nobody anything, however large its ratio. */
const MIN_DURATION_CHANGE_MS = 50;

export type Reason =
  /** Failing since the run at `since`; `runs` results in a row. */
  | { type: 'broken'; since: number; runs: number }
  /** `unstable` of the `ran` results shown were flaky or failed. */
  | { type: 'flaky'; unstable: number; ran: number }
  | { type: 'worse' }
  | { type: 'better' }
  /** Green again from the run at `since`. */
  | { type: 'fixed'; since: number };

export type Line = {
  node: ResultNode;
  testId: string;
  stage?: string;
  variant?: string;
  /** The names above the node, outermost first. */
  trail: string[];
  /** What this line's strip and value show: the measure that moved, or the one the view asks for. */
  measure: Measure;
  trend: Trend;
  reason?: Reason;
};

export const SECTIONS = ['broken', 'flaky', 'worse', 'better'] as const;

export type Section = (typeof SECTIONS)[number];

export type HealthyGroup = { node: ResultNode; lines: Line[] };

export type Triage = {
  attention: Record<Section, Line[]>;
  healthy: HealthyGroup[];
};

type Placed = { node: ResultNode; trail: string[] };

const testsUnder = (node: ResultNode, trail: string[] = []): Placed[] =>
  node.type === 'group'
    ? node.children.flatMap((child) => testsUnder(child, child.type === 'group' ? [...trail, child.name] : trail))
    : [{ node, trail }];

type Result = { index: number; cell: Cell };

/** What ran, oldest first; a skipped test says nothing about its health. */
const resultsOf = ({ cells }: ResultNode): Result[] =>
  cells.flatMap((cell, index) => (cell && cell.status !== 'skipped' ? [{ index, cell }] : []));

const isFailed = ({ cell }: Result) => cell.status === 'failed';

/** Runs of consecutive failures; one is an outage, several are a test that cannot decide. */
const countOutages = (results: readonly Result[]): number =>
  results.filter((result, position) => isFailed(result) && (position === 0 || !isFailed(results[position - 1]))).length;

/** What a test's status alone says about it. */
export const statusReason = (node: ResultNode): Extract<Reason, { type: 'broken' | 'flaky' | 'fixed' }> | undefined => {
  const results = resultsOf(node);
  const last = results.at(-1);
  if (!last || last.index < node.cells.length - RECENT) {
    return undefined;
  }

  const lastGreen = results.findLastIndex((result) => !isFailed(result));
  if (isFailed(last)) {
    const failures = results.slice(lastGreen + 1);
    return { type: 'broken', since: failures[0].index, runs: failures.length };
  }

  const recent = results.slice(-FLAKY_WINDOW);
  if (recent.some(({ cell }) => cell.status === 'flaky') || countOutages(recent) > 1) {
    const unstable = results.filter(({ cell }) => cell.status !== 'passed').length;
    return { type: 'flaky', unstable, ran: results.length };
  }

  const lastFailed = results.findLastIndex(isFailed);
  const greens = results.slice(lastFailed + 1);
  return lastFailed >= 0 && greens.length <= RECENT ? { type: 'fixed', since: greens[0].index } : undefined;
};

/** The measures whose trend can put a test on the wall. */
const watchedMeasures = ({ axis, measure }: DashboardView): Measure[] =>
  axis === 'score' ? ['score'] : axis === 'runs' && measure !== 'status' ? [measure] : ['durationMs', 'score'];

/** The trend of a measure, flat when the change is too small to matter. */
export const steadyTrend = (node: ResultNode, measure: Measure, metrics: Matrix['metrics']): Trend => {
  const info = infoOf(measure, metrics);
  const values = node.cells.map((cell) => valueOf(cell, measure)).filter((value) => value !== undefined);
  const trend = trendOf(values, info);
  const latest = values.at(-1);
  if (trend.direction === 'flat' || trend.change === undefined || latest === undefined) {
    return trend;
  }
  // The size in ms is recovered from the ratio, since a trend carries only that.
  const isTrivial = measure === 'durationMs' && Math.abs(latest - latest / (1 + trend.change)) < MIN_DURATION_CHANGE_MS;
  return isTrivial ? { ...trend, direction: 'flat' } : trend;
};

type Moved = { node: ResultNode; measure: Measure; trend: Trend };

/** Where a test moved: its stages when they say which part did, else the test as a whole. */
const movesOf = (test: ResultNode, measures: readonly Measure[], metrics: Matrix['metrics']): Moved[] => {
  const firstMove = (node: ResultNode): Moved[] =>
    measures
      .map((measure) => ({ node, measure, trend: steadyTrend(node, measure, metrics) }))
      .filter(({ trend }) => trend.direction !== 'flat')
      .slice(0, 1);
  const stages = test.children.flatMap(firstMove);
  return stages.length > 0 ? stages : firstMove(test);
};

const size = ({ trend }: Line) => Math.abs(trend.change ?? 0);

const since = ({ reason }: Line) => (reason?.type === 'broken' ? reason.since : 0);

const rate = ({ reason }: Line) => (reason?.type === 'flaky' ? reason.unstable / reason.ran : 0);

export type TriageOptions = {
  tree: readonly ResultNode[];
  metrics: Matrix['metrics'];
  view: DashboardView;
};

/** Sorts tests by what they need; a test that needs nothing stays in its group of the tree. */
export const triage = ({ tree, metrics, view }: TriageOptions): Triage => {
  const measures = watchedMeasures(view);
  const shown = view.axis === 'score' ? 'score' : view.axis === 'runs' ? view.measure : 'durationMs';
  const attention: Triage['attention'] = { broken: [], flaky: [], worse: [], better: [] };
  const placed = new Set<string>();

  const toLine = ({ node, trail }: Placed, reason?: Reason): Line => ({
    node,
    testId: node.row?.testId ?? node.id,
    ...(node.variant ? { variant: node.variant } : {}),
    trail,
    measure: shown,
    trend: steadyTrend(node, shown, metrics),
    ...(reason ? { reason } : {}),
  });

  for (const root of tree) {
    for (const test of testsUnder(root, root.type === 'group' ? [root.name] : [])) {
      const reason = statusReason(test.node);
      if (reason) {
        attention[reason.type === 'fixed' ? 'better' : reason.type].push(toLine(test, reason));
        placed.add(test.node.id);
        continue;
      }
      for (const { node, measure, trend } of movesOf(test.node, measures, metrics)) {
        const isStage = node.type === 'stage';
        attention[trend.direction === 'better' ? 'better' : 'worse'].push({
          ...toLine(test, { type: trend.direction === 'better' ? 'better' : 'worse' }),
          node,
          ...(isStage ? { stage: node.name, trail: [...test.trail, test.node.name] } : {}),
          measure,
          trend,
        });
        placed.add(test.node.id);
      }
    }
  }

  attention.broken.sort((left, right) => since(right) - since(left));
  attention.flaky.sort((left, right) => rate(right) - rate(left));
  attention.worse.sort((left, right) => size(right) - size(left));
  attention.better.sort((left, right) => size(right) - size(left));

  return {
    attention,
    healthy: filterTree(tree, (test) => !placed.has(test.id)).map((node) => ({
      node,
      lines: testsUnder(node).map((test) => toLine(test)),
    })),
  };
};

/** The runs between which a line's test changed; a flaky one did not change once. */
export const turnOfLine = ({ node, reason, measure }: Line, metrics: Matrix['metrics']): Turn | undefined => {
  switch (reason?.type) {
    case 'broken':
    case 'fixed':
      return turnAt(node.cells, reason.since);
    case 'worse':
    case 'better':
      return turnOf(
        node.cells.map((cell) => valueOf(cell, measure)),
        infoOf(measure, metrics),
      );
    default:
      return undefined;
  }
};

export type RunTotals = { failed: number; flaky: number; passed: number; skipped: number };

/** Each run's counts over the tests shown, which a run's own summary cannot give once a kind is chosen. */
export const totalsOf = (tree: readonly ResultNode[], runs: number): RunTotals[] => {
  const totals = Array.from({ length: runs }, () => ({ failed: 0, flaky: 0, passed: 0, skipped: 0 }));
  for (const { node } of tree.flatMap((root) => testsUnder(root))) {
    node.cells.forEach((cell, index) => {
      if (cell) {
        totals[index][cell.status]++;
      }
    });
  }
  return totals;
};

/**
 * How each run's counts differ from the previous result of every test in it, so that runs of different suites are never
 * set against each other. A test without an earlier result adds nothing; a run of only such tests has no changes.
 */
export const changesOf = (tree: readonly ResultNode[], runs: number): (RunTotals | undefined)[] => {
  const changes: (RunTotals | undefined)[] = Array.from({ length: runs }, () => undefined);
  for (const { node } of tree.flatMap((root) => testsUnder(root))) {
    let previous: Cell | undefined;
    node.cells.forEach((cell, index) => {
      if (!cell) {
        return;
      }
      if (previous) {
        const change = (changes[index] ??= { failed: 0, flaky: 0, passed: 0, skipped: 0 });
        change[cell.status]++;
        change[previous.status]--;
      }
      previous = cell;
    });
  }
  return changes;
};

/** As many as fit where the strip of runs was. */
const MAX_METRICS = 4;

export type Wall = Triage & {
  metrics: string[];
  totals: RunTotals[];
  /** Per run; absent where no test had an earlier result. */
  changes: (RunTotals | undefined)[];
};

/** All that the wall shows of the results for a view. */
export const wallOf = (matrix: Matrix, view: DashboardView): Wall => {
  const tree = viewTree(matrix, view);
  // A run's counts are of all its tests, also while only the troubled ones are listed.
  const all = viewTree(matrix, { ...view, onlyTroubled: false });
  return {
    ...triage({ tree, metrics: matrix.metrics, view }),
    metrics: metricNames({ id: '', type: 'group', name: '', cells: [], children: tree }).slice(0, MAX_METRICS),
    totals: totalsOf(all, matrix.runs.length),
    changes: changesOf(all, matrix.runs.length),
  };
};
