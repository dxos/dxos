//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type Cell, type Matrix, type RunSummary } from '@dxos/qa';

import { groupByDay, runOfDay } from './days.ts';

const run = (id: string, day: number, hour: number, passed: number, score?: number): RunSummary => ({
  // In the reader's time zone, which is what a day is of.
  run: { id, name: 'Check', trigger: 'ci', startedAt: new Date(2026, 11, day, hour).toISOString() },
  source: { repository: 'dxos/dxos', commit: id, dirty: false },
  machines: [],
  counts: { passed, failed: 0, flaky: 0, skipped: 1 },
  ...(score === undefined ? {} : { score }),
  durationMs: 100,
});

const cell = (status: Cell['status'], durationMs: number, metrics: Cell['metrics'] = {}): Cell => ({
  status,
  ...(status === 'skipped' ? {} : { score: status === 'failed' ? 0 : 1 }),
  durationMs,
  metrics,
});

const matrixOf = (cells: (Cell | null)[]): Matrix => ({
  runs: [run('a', 26, 0, 1, 1), run('b', 26, 12, 3, 0.5), run('c', 26, 23, 0), run('d', 27, 1, 1, 1)],
  rows: [{ testId: 'test', path: ['package', 'test'], kind: 'unit', cells }],
  metrics: {},
  readAt: '',
  truncated: false,
});

describe('groupByDay', () => {
  test('the runs of a day are one column, named by the newest and counting all', ({ expect }) => {
    const { matrix, days } = groupByDay(matrixOf([null, null, null, null]));
    expect(days.map(({ runs }) => runs.map(({ run }) => run.id))).toEqual([['a', 'b', 'c'], ['d']]);
    expect(matrix.runs.map(({ run }) => run.id)).toEqual(['c', 'd']);
    expect(matrix.runs[0]).toMatchObject({ counts: { passed: 4, skipped: 3 }, score: 0.625, durationMs: 300 });
    expect(matrix.rows[0].cells).toEqual([null, null]);
  });

  test('a failure shows though the test passed later that day, and a skip measures nothing', ({ expect }) => {
    const { matrix, days } = groupByDay(
      matrixOf([cell('failed', 10, { heap: 1 }), cell('passed', 30, { heap: 3 }), cell('skipped', 0), null]),
    );
    const [row] = matrix.rows;
    expect(row.cells).toEqual([{ status: 'failed', score: 0.5, durationMs: 20, metrics: { heap: 2 } }, null]);
    expect(runOfDay(days[0], row)?.run.id).toBe('a');
    expect(runOfDay(days[1], row)).toBeUndefined();
  });

  test('of the runs with the same status, the cell is about the newest', ({ expect }) => {
    const { matrix, days } = groupByDay(matrixOf([cell('passed', 1), cell('passed', 1), null, null]));
    expect(runOfDay(days[0], matrix.rows[0])?.run.id).toBe('b');
  });

  test('the worst stage of a test is taken in each run, and the median over the day', ({ expect }) => {
    const matrix = matrixOf([cell('passed', 1), cell('passed', 1), null, null]);
    const stage = (name: string, first: number, second: number) => ({
      ...matrix.rows[0],
      stage: name,
      cells: [cell('passed', 1, { heapBytes: first }), cell('passed', 1, { heapBytes: second }), null, null],
    });
    const rows = [matrix.rows[0], stage('open', 100, 0), stage('close', 0, 100)];
    const grouped = groupByDay({ ...matrix, rows }).matrix;
    expect(grouped.rows[0].cells[0]?.metrics).toEqual({ heapBytes: 100 });
    expect(grouped.rows[1].cells[0]?.metrics).toEqual({ heapBytes: 50 });
  });
});
