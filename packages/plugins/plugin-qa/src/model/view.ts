//
// Copyright 2026 DXOS.org
//

import { type Matrix, type TestKind } from '@dxos/qa';

import { FIXED_MEASURES, type Measure, type ResultNode, buildTree, filterTree, isTroubled } from './tree.ts';

/** What the columns are: one per run, one per metric of a single run, or the score alone. */
export type Axis = 'runs' | 'metrics' | 'score';

export const AXES: readonly Axis[] = ['runs', 'metrics', 'score'];

export type DashboardView = {
  axis: Axis;
  /** What a cell shows when the columns are runs. */
  measure: Measure;
  /** Every kind when absent. */
  kind?: TestKind;
  /** Only the tests that failed or were flaky in a run shown. */
  onlyTroubled: boolean;
};

export const DEFAULT_VIEW: DashboardView = { axis: 'runs', measure: 'status', onlyTroubled: false };

export type Selection = { testId: string; stage?: string; runId?: string };

/** What every dashboard design takes, so a story or a container can swap one for another. */
export type DashboardProps = {
  matrix: Matrix;
  view: DashboardView;
  onViewChange: (view: DashboardView) => void;
  selection?: Selection;
  onSelectionChange: (selection: Selection | undefined) => void;
};

/** The tree a view shows: its kind and trouble filters applied. */
export const viewTree = (matrix: Matrix, { kind, onlyTroubled }: DashboardView): ResultNode[] =>
  filterTree(buildTree(matrix), (test) => (!kind || test.row?.kind === kind) && (!onlyTroubled || isTroubled(test)));

/** Everything a cell can show: the fixed measures, then the metrics by name. */
export const measuresOf = (matrix: Matrix): Measure[] => [...FIXED_MEASURES, ...Object.keys(matrix.metrics).sort()];
