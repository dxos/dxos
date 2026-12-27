//
// Copyright 2026 DXOS.org
//

import { type Matrix } from '@dxos/qa';

/**
 * The results without the demos, which check nothing: a run of nothing else would otherwise be the latest run, with no
 * test passed or failed in it.
 */
export const withoutDemos = (matrix: Matrix): Matrix => {
  const demos = matrix.rows.filter(({ kind }) => kind === 'demo');
  if (demos.length === 0) {
    return matrix;
  }
  const tests = matrix.rows.filter(({ kind }) => kind !== 'demo');
  const holds = (rows: Matrix['rows'], index: number) => rows.some(({ cells }) => cells[index] != null);
  const kept = matrix.runs.flatMap((_, index) => (holds(demos, index) && !holds(tests, index) ? [] : [index]));
  return {
    ...matrix,
    runs: kept.map((index) => matrix.runs[index]),
    rows: tests.map((row) => ({ ...row, cells: kept.map((index) => row.cells[index]) })),
  };
};
