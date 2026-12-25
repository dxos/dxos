//
// Copyright 2026 DXOS.org
//

import { type Matrix } from '@dxos/qa';

import { type Axis, type DashboardView, FIXED_MEASURES, type Measure, type ResultNode, metricNames } from '#model';

export type GridColumn = {
  id: string;
  /** `bar` is the score drawn to scale; `change` is the trend in numbers. */
  type: 'run' | 'measure' | 'bar' | 'change';
  measure: Measure;
  /** The run a cell reads, as an index into the row's cells. */
  runIndex: number;
  width: number;
};

export const ROW_HEIGHT = 28;
export const HEADER_HEIGHT = 48;
export const TREND_WIDTH = 120;

const STATUS_WIDTH = 32;
const VALUE_WIDTH = 56;
const MEASURE_WIDTH = 104;
const MIN_BAR_WIDTH = 240;
const MAX_BAR_WIDTH = 720;
const CHANGE_WIDTH = 112;

/** The run that the metrics and score columns show, and whose failures the tree counts: the latest that tested anything. */
export const currentRunIndex = ({ runs, rows }: Pick<Matrix, 'runs' | 'rows'>, runId?: string): number => {
  const selected = runId === undefined ? -1 : runs.findIndex(({ run }) => run.id === runId);
  if (selected >= 0) {
    return selected;
  }
  const tests = rows.filter(({ kind }) => kind !== 'demo');
  const latest = runs.findLastIndex((_, index) => tests.some(({ cells }) => cells[index] !== null));
  return latest < 0 ? runs.length - 1 : latest;
};

/** What the sparkline follows: the cell's own measure when the columns are runs, else the score. */
export const trendMeasure = ({ axis, measure }: DashboardView): Measure => (axis === 'runs' ? measure : 'score');

export const makeColumns = (
  runs: Matrix['runs'],
  tree: readonly ResultNode[],
  axis: Axis,
  measure: Measure,
  runIndex: number,
  /** The room beside the tree, which the score bar fills up to a readable length. */
  available: number,
): GridColumn[] => {
  switch (axis) {
    case 'runs':
      return runs.map(({ run }, index) => ({
        id: run.id,
        type: 'run',
        measure,
        runIndex: index,
        width: measure === 'status' ? STATUS_WIDTH : VALUE_WIDTH,
      }));
    case 'metrics':
      return [...FIXED_MEASURES, ...new Set(tree.flatMap(metricNames))].map((name) => ({
        id: name,
        type: 'measure',
        measure: name,
        runIndex,
        width: MEASURE_WIDTH,
      }));
    case 'score': {
      const width = Math.min(MAX_BAR_WIDTH, Math.max(MIN_BAR_WIDTH, available - CHANGE_WIDTH));
      return [
        { id: 'score', type: 'bar', measure: 'score', runIndex, width },
        { id: 'change', type: 'change', measure: 'score', runIndex, width: CHANGE_WIDTH },
      ];
    }
  }
};
