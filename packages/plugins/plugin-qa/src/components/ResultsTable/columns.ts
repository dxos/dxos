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
/** Under its name, a status has more room than under a day. */
const STATUS_COLUMN_WIDTH = 56;
/** Room for the longest value with its status mark. */
const MEASURE_WIDTH = 72;
/** A generous width of a character in the header's text, so an estimate is never too narrow. */
const CHARACTER_WIDTH = 7;
const HEADER_PADDING = 16;

/** The parts a metric's name may be broken into: `peak heap` at its space, and `reactCommits` before its capital. */
export const nameParts = (name: string): string[] => name.split(/(?<= )|(?<=[a-z\d])(?=[A-Z])/);

/** The narrowest column that shows the whole name in two lines. */
export const metricWidth = (name: string): number => {
  const parts = nameParts(name);
  const widths = parts.map((_, index) =>
    Math.max(
      parts
        .slice(0, index + 1)
        .join('')
        .trimEnd().length,
      parts
        .slice(index + 1)
        .join('')
        .trimEnd().length,
    ),
  );
  return Math.max(MEASURE_WIDTH, Math.min(...widths) * CHARACTER_WIDTH + HEADER_PADDING);
};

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
        width: name === 'status' ? STATUS_COLUMN_WIDTH : name === 'durationMs' ? MEASURE_WIDTH : metricWidth(name),
      }));
  }
};
