//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import { type TestStatus } from '@dxos/qa';
import { makeMemoryClient, seedDemo, seedReports } from '@dxos/qa/testing';

import { type Flow, type ResultNode, buildTree } from '#model';

import { withoutDemos } from '../demos.ts';
import {
  type Line,
  changesOf,
  movedMost,
  overviewOf,
  packagesOf,
  statusReason,
  steadyTrend,
  totalsOf,
  triage,
} from './triage.ts';

const matrixOf = (runs: number) => {
  const reports = seedReports();
  const ids = [...new Set(reports.map(({ run }) => run.id))].slice(0, runs);
  return Effect.runSync(makeMemoryClient(reports.filter(({ run }) => ids.includes(run.id))).getMatrix({}));
};

const sort = (runs = 30) => {
  const matrix = matrixOf(runs);
  return triage(buildTree(matrix), matrix.metrics);
};

const names = (lines: readonly Line[]) => lines.map(({ node, trail }) => [...trail, node.name].join(' › '));

const nodeOf = (statuses: (TestStatus | null)[]): ResultNode => ({
  id: 'test',
  type: 'test',
  name: 'test',
  cells: statuses.map((status) => (status ? { status, score: 1, durationMs: 10, metrics: {} } : null)),
  children: [],
});

const repeat = (status: TestStatus, count: number) => Array.from({ length: count }, () => status);

describe('triage of the seeded runs', () => {
  test('each kind of trouble lands in its own section', ({ expect }) => {
    const attention = sort();
    expect(names(attention.broken)).toEqual(['composer-e2e › Inbox › sends a reply']);
    expect(names(attention.flaky)).toEqual(['echo-client › Replication › syncs two peers after a partition']);
    expect(names(attention.worse)).toEqual(['composer-app › Projects with tasks › open project']);
    expect(names(attention.better)).toEqual(['composer-app › Large document › open document']);
  });

  test('a broken test names the run it broke in, and a flaky one its rate', ({ expect }) => {
    const attention = sort();
    expect(attention.broken[0].reason).toEqual({ type: 'broken', since: 26, runs: 4 });
    expect(attention.flaky[0].reason).toEqual({ type: 'flaky', unstable: 9, ran: 30 });
  });

  test('a line shows the measure that moved', ({ expect }) => {
    const [line] = sort().worse;
    expect(line).toMatchObject({ measure: 'durationMs', stage: 'open project' });
    expect(line.trend.change).toBeGreaterThan(0.5);
  });

  test('a fix is news for a few runs, then the test is left out', ({ expect }) => {
    const cursor = 'echo-client › Replication › resumes from a stored cursor';
    expect(names(sort(12).broken)).toContain(cursor);
    const [fixed] = sort(16).better.filter(({ reason }) => reason?.type === 'fixed');
    expect(fixed.reason).toEqual({ type: 'fixed', since: 14 });
    expect(names(sort().better)).not.toContain(cursor);
  });

  test('a run missing a suite counts what it ran', ({ expect }) => {
    const matrix = matrixOf(30);
    const totals = totalsOf(buildTree(matrix), matrix.runs.length);
    expect(totals).toEqual(matrix.runs.map(({ counts }) => counts));
    expect(totals[20].passed - totals[21].passed).toBeGreaterThan(0);
  });
});

describe('overview', () => {
  const reports = seedReports();
  const matrix = matrixOf(30);

  test('a run of demos only is not a run of tests', ({ expect }) => {
    const all = Effect.runSync(makeMemoryClient([...reports, seedDemo(reports)]).getMatrix({ runs: 31 }));
    expect(all.runs).toHaveLength(matrix.runs.length + 1);
    const shown = withoutDemos(all);
    expect(shown.runs.map(({ run }) => run.id)).toEqual(matrix.runs.map(({ run }) => run.id));
    expect(shown.rows).toEqual(matrix.rows);
    const { totals, changes, attention } = overviewOf(all, []);
    expect(totals).toEqual(overviewOf(matrix, []).totals);
    expect(changes).toHaveLength(matrix.runs.length);
    expect(attention.broken[0].reason).toEqual({ type: 'broken', since: 26, runs: 4 });
  });

  test('a run that holds a demo beside tests stays, without the demo', ({ expect }) => {
    const [demo] = seedDemo(reports).tests;
    const last = reports.length - 1;
    const mixed = reports.map((report, index) =>
      index === last ? { ...report, tests: [...report.tests, demo] } : report,
    );
    const shown = withoutDemos(Effect.runSync(makeMemoryClient(mixed).getMatrix({})));
    expect(shown.runs).toHaveLength(matrix.runs.length);
    expect(shown.rows.map(({ kind }) => kind)).not.toContain('demo');
  });

  test('packages are told by the last result of each test, the worst first', ({ expect }) => {
    const packages = packagesOf(buildTree(matrix));
    expect(packages[0]).toMatchObject({ node: { name: 'composer-e2e' }, latest: { failed: 1 } });
    const tests = matrix.rows.filter(({ stage }) => stage === undefined).length;
    expect(packages.reduce((total, { tests }) => total + tests, 0)).toBe(tests);
  });

  test('the performance test that moved the most comes first', ({ expect }) => {
    const [first, ...rest] = movedMost(buildTree(matrix), matrix.metrics);
    expect(first.trend.direction).not.toBe('flat');
    expect(rest.length).toBeLessThan(4);
  });

  test('flows are counted by their tests, and the failing ones are named', ({ expect }) => {
    const flowOf = (id: string, automated: string[]): Flow => ({
      id,
      test: id,
      title: id,
      package: '@dxos/composer-app',
      file: 'APP.mdl',
      automated,
    });
    const { counts, failing } = overviewOf(matrix, [
      flowOf('QA-1', ['composer-e2e:inbox.spec.ts#Inbox › sends a reply']),
      flowOf('QA-2', ['composer-e2e:gone.spec.ts#Gone › never ran']),
      flowOf('QA-3', []),
    ]).flows;
    expect(counts).toEqual({ passing: 0, failing: 1, notRun: 1, manual: 1 });
    expect(failing.map(({ id }) => id)).toEqual(['QA-1']);
  });
});

describe('changes of a run', () => {
  const unit = nodeOf(['passed', 'passed', null]);
  const none = { failed: 0, flaky: 0, passed: 0, skipped: 0 };

  test('a run of other tests than the run before has nothing to compare', ({ expect }) => {
    const fresh = [nodeOf([null, null, 'failed']), nodeOf([null, null, 'passed']), nodeOf([null, null, 'skipped'])];
    expect(changesOf([unit, ...fresh], 3)).toEqual([undefined, none, undefined]);
  });

  test('each test is compared with its own last result, across runs without it', ({ expect }) => {
    const broke = nodeOf(['passed', null, 'failed']);
    const firstFailure = nodeOf([null, null, 'failed']);
    expect(changesOf([unit, broke, firstFailure], 3)[2]).toEqual({ ...none, failed: 1, passed: -1 });
  });
});

describe('steady trend', () => {
  const trendOfDurations = (durations: number[]) =>
    steadyTrend(
      {
        ...nodeOf([]),
        cells: durations.map((durationMs) => ({ status: 'passed', score: 1, durationMs, metrics: {} })),
      },
      'durationMs',
      {},
    ).direction;

  test('a jump beyond the noise is a change, the noise itself is not', ({ expect }) => {
    const calm = [1000, 1010, 990, 1005, 995, 1000];
    expect(trendOfDurations([...calm, ...calm.map((value) => value * 1.3)])).toBe('worse');
    const jittery = [1000, 1400, 950, 1450, 1000, 1100];
    expect(trendOfDurations([...jittery, ...jittery.map((value) => value * 1.2)])).toBe('flat');
  });

  test('a fast test that doubles is still fast', ({ expect }) => {
    expect(trendOfDurations([...Array(8).fill(4), ...Array(5).fill(8)])).toBe('flat');
  });
});

describe('status', () => {
  test('one old outage is not flakiness, two are', ({ expect }) => {
    expect(statusReason(nodeOf([...repeat('failed', 2), ...repeat('passed', 8)]))).toBeUndefined();
    expect(statusReason(nodeOf(['failed', 'passed', 'failed', ...repeat('passed', 6)]))).toMatchObject({
      type: 'flaky',
      unstable: 2,
      ran: 9,
    });
  });

  test('an old flake is forgotten', ({ expect }) => {
    expect(statusReason(nodeOf(['flaky', ...repeat('passed', 14)]))).toBeUndefined();
    expect(statusReason(nodeOf(['flaky', ...repeat('passed', 13)]))?.type).toBe('flaky');
  });

  test('a failing test stays broken through a missing run, until it is gone for good', ({ expect }) => {
    expect(statusReason(nodeOf(['passed', 'failed', null, 'failed', null]))).toEqual({
      type: 'broken',
      since: 1,
      runs: 2,
    });
    expect(statusReason(nodeOf(['failed', null, null, null, null, null]))).toBeUndefined();
  });

  test('a test that has only ever been skipped has nothing to say', ({ expect }) => {
    expect(statusReason(nodeOf(repeat('skipped', 6)))).toBeUndefined();
  });
});
