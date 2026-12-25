//
// Copyright 2026 DXOS.org
//

import { type Matrix } from '@dxos/qa';

import { type DashboardView, type Measure, type ResultNode, metricNames, valueOf } from '#model';

export type GridColumn = {
  id: string;
  measure: Measure;
  /** The run a cell reads, as an index into the row's cells; the latest that measured it when absent. */
  runIndex?: number;
  width: number;
};

/** Where a column's cell is in the row; negative when no run measured it. */
export const cellIndexOf = ({ cells }: ResultNode, { measure, runIndex }: GridColumn): number =>
  runIndex ??
  cells.findLastIndex((cell) => (measure === 'status' ? cell !== null : valueOf(cell, measure) !== undefined));

export const ROW_HEIGHT = 28;
export const HEADER_HEIGHT = 48;
export const CURRENT_WIDTH = 172;

const STATUS_WIDTH = 32;
const VALUE_WIDTH = 56;
const MEASURE_WIDTH = 104;

/** The run whose failures the tree counts: the latest that tested anything. */
export const currentRunIndex = ({ runs, rows }: Pick<Matrix, 'runs' | 'rows'>, runId?: string): number => {
  const selected = runId === undefined ? -1 : runs.findIndex(({ run }) => run.id === runId);
  if (selected >= 0) {
    return selected;
  }
  const tests = rows.filter(({ kind }) => kind !== 'demo');
  const latest = runs.findLastIndex((_, index) => tests.some(({ cells }) => cells[index] !== null));
  return latest < 0 ? runs.length - 1 : latest;
};

/** What the column beside the names shows: the cells' own measure when the columns are runs, else the score. */
export const currentMeasure = ({ axis, measure }: DashboardView): Measure => (axis === 'runs' ? measure : 'score');

export const makeColumns = (
  runs: Matrix['runs'],
  tree: readonly ResultNode[],
  { axis, measure }: Pick<DashboardView, 'axis' | 'measure'>,
): GridColumn[] => {
  switch (axis) {
    case 'runs':
      return runs.map(({ run }, runIndex) => ({
        id: run.id,
        measure,
        runIndex,
        width: measure === 'status' ? STATUS_WIDTH : VALUE_WIDTH,
      }));
    case 'metrics':
      // Without the score, which has the column beside the names.
      return ['status', 'durationMs', ...new Set(tree.flatMap(metricNames))].map((name) => ({
        id: name,
        measure: name,
        width: MEASURE_WIDTH,
      }));
  }
};
