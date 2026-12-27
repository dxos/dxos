//
// Copyright 2026 DXOS.org
//

import { type Matrix, type TestKind } from '@dxos/qa';

import { type Flow } from './flows.ts';
import {
  FIXED_MEASURES,
  type Measure,
  type ResultNode,
  buildFlowTree,
  buildTree,
  filterTree,
  isTroubled,
} from './tree.ts';

export const AXES = ['runs', 'metrics'] as const;

/** What the columns are: one measure in each run, or the latest of every measure. */
export type Axis = (typeof AXES)[number];

export type DashboardView = {
  axis: Axis;
  /** What a cell shows when the columns are runs. */
  measure: Measure;
  /** Every kind when absent. */
  kind?: TestKind;
  /** Only the tests that failed or were flaky in a run shown. */
  onlyTroubled: boolean;
  /** One column for all the runs of a day, when the columns are runs. */
  groupByDay: boolean;
  /** Only the runs of the main branch. */
  onlyMain: boolean;
};

export const DEFAULT_VIEW: DashboardView = {
  axis: 'runs',
  measure: 'status',
  onlyTroubled: false,
  groupByDay: true,
  onlyMain: true,
};

export type Selection = { testId: string; stage?: string; runId?: string };

/** What every dashboard design takes, so a story or a container can swap one for another. */
export type DashboardProps = {
  matrix: Matrix;
  view: DashboardView;
  onViewChange: (view: DashboardView) => void;
  selection?: Selection;
  onSelectionChange: (selection: Selection | undefined) => void;
};

/** The tree a view shows, with its kind and trouble filters applied: of the specs' flows when they are given. */
export const viewTree = (
  matrix: Matrix,
  { kind, onlyTroubled }: DashboardView,
  flows?: readonly Flow[],
): ResultNode[] =>
  filterTree(
    flows ? buildFlowTree(matrix, flows) : buildTree(matrix),
    (test) => (!kind || test.row?.kind === kind) && (!onlyTroubled || isTroubled(test)),
    !kind && !onlyTroubled,
  );

/**
 * A view as these results can show it: what is chosen on one page is kept for the others, which can lack the metric or
 * the kind.
 */
export const fitView = (view: DashboardView, matrix: Matrix): DashboardView => {
  const { kind, ...rest } = view;
  const hasKind = kind !== undefined && (kind !== 'demo' || matrix.rows.some((row) => row.kind === kind));
  return {
    ...rest,
    measure: measuresOf(matrix).includes(view.measure) ? view.measure : DEFAULT_VIEW.measure,
    ...(hasKind ? { kind } : {}),
  };
};

/** Everything a cell can show: the fixed measures, then the metrics by name. */
export const measuresOf = (matrix: Matrix): Measure[] => [...FIXED_MEASURES, ...Object.keys(matrix.metrics).sort()];
