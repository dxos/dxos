//
// Copyright 2026 DXOS.org
//

import { type Cell, type Matrix, type MatrixRow, type RunSummary, TestStatus } from '@dxos/qa';

import { withStageMetrics } from './combine.ts';
import { medianOf } from './measure.ts';
import { worstStatus } from './tree.ts';

/** The runs that one column stands for, oldest first. */
export type Day = { runs: readonly RunSummary[]; cellsOf: (row: MatrixRow) => readonly (Cell | null)[] };

export type DayMatrix = {
  /** One column per day, whose summary is that of its newest run with the counts of all of them. */
  matrix: Matrix;
  /** In the order of the matrix's runs. */
  days: readonly Day[];
};

const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

/** The worst status, so that a day never hides a failure, and what its runs typically measured. */
const combineCells = (cells: readonly (Cell | null)[]): Cell | null => {
  const present = cells.filter((cell) => cell !== null);
  if (present.length <= 1) {
    return present.at(0) ?? null;
  }
  const status = worstStatus(present.map(({ status }) => status));
  // A skipped run measured nothing.
  const measured = status === 'skipped' ? present : present.filter((cell) => cell.status !== 'skipped');
  const scores = measured.flatMap(({ score }) => score ?? []);
  const names = new Set(measured.flatMap(({ metrics }) => Object.keys(metrics)));
  return {
    status,
    ...(scores.length > 0 ? { score: mean(scores) } : {}),
    durationMs: medianOf(measured.map(({ durationMs }) => durationMs)) ?? 0,
    metrics: Object.fromEntries(
      [...names].map((name) => [name, medianOf(measured.map(({ metrics }) => metrics[name])) ?? 0]),
    ),
  };
};

const scoredTests = ({ counts: { passed, failed, flaky } }: RunSummary): number => passed + failed + flaky;

const combineRuns = (runs: readonly RunSummary[]): RunSummary => {
  const { score: _, ...newest } = runs[runs.length - 1];
  const scored = runs.filter(({ score }) => score !== undefined);
  const tests = scored.reduce((sum, run) => sum + scoredTests(run), 0);
  const counts = { passed: 0, failed: 0, flaky: 0, skipped: 0 };
  for (const run of runs) {
    for (const status of TestStatus.literals) {
      counts[status] += run.counts[status];
    }
  }
  return {
    ...newest,
    counts,
    ...(tests > 0 ? { score: scored.reduce((sum, run) => sum + (run.score ?? 0) * scoredTests(run), 0) / tests } : {}),
    durationMs: runs.reduce((sum, { durationMs }) => sum + durationMs, 0),
  };
};

/** The reader's own day. */
const dayOf = ({ run }: RunSummary): string => new Date(run.startedAt).toDateString();

const keyOf = ({ testId, stage }: MatrixRow): string => JSON.stringify([testId, stage]);

/** The matrix with the runs of each day in one column. */
export const groupByDay = (matrix: Matrix): DayMatrix => {
  const groups = [...Map.groupBy(matrix.runs.keys(), (index) => dayOf(matrix.runs[index])).values()];
  const source = new Map(matrix.rows.map((row) => [keyOf(row), row]));
  const stages = Map.groupBy(
    matrix.rows.filter(({ stage }) => stage !== undefined),
    ({ testId }) => testId,
  );
  // What a run's stages add up to is taken per run, since medians of the stages would not add up to the day's median.
  const cellOf = (row: MatrixRow, index: number): Cell | null => {
    const cell = row.cells[index];
    const own = row.stage === undefined ? stages.get(row.testId) : undefined;
    return (
      cell &&
      (own
        ? withStageMetrics(
            cell,
            own.map(({ cells }) => cells[index]),
            matrix.metrics,
          )
        : cell)
    );
  };
  return {
    matrix: {
      ...matrix,
      runs: groups.map((indexes) => combineRuns(indexes.map((index) => matrix.runs[index]))),
      rows: matrix.rows.map((row) => ({
        ...row,
        cells: groups.map((indexes) => combineCells(indexes.map((index) => cellOf(row, index)))),
      })),
    },
    days: groups.map((indexes) => ({
      runs: indexes.map((index) => matrix.runs[index]),
      cellsOf: (row) => indexes.map((index) => source.get(keyOf(row))?.cells[index] ?? null),
    })),
  };
};

/** The run that a row's cell is about: the newest of the day with the status the cell shows. */
export const runOfDay = ({ runs, cellsOf }: Day, row: MatrixRow): RunSummary | undefined => {
  const cells = cellsOf(row);
  const status = worstStatus(cells.flatMap((cell) => cell?.status ?? []));
  return runs[cells.findLastIndex((cell) => cell?.status === status)];
};
