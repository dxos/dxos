//
// Copyright 2026 DXOS.org
//

import { type Metric, type TestResult } from '@dxos/qa';

export type BudgetState = 'pass' | 'warn' | 'fail';

export type Budget = {
  state: BudgetState;
  /** How much of the allowance is used; above 1 is past it, whichever direction is better. */
  usage: number;
  /** Where the target is on the same scale; absent when the allowance is the target. */
  targetUsage?: number;
};

const ratio = (part: number, whole: number): number => (whole === 0 ? (part === 0 ? 0 : Infinity) : part / whole);

/** Scores a metric against the budget stored with it; undefined when it has none. */
export const budgetOf = ({ value, direction, target, limit }: Metric): Budget | undefined => {
  const allowed = limit ?? target;
  if (allowed === undefined) {
    return undefined;
  }
  const higher = direction === 'higher';
  const meets = (bound: number) => (higher ? value >= bound : value <= bound);
  const usageOf = (amount: number) => (higher ? ratio(allowed, amount) : ratio(amount, allowed));
  const state =
    target !== undefined && meets(target)
      ? 'pass'
      : limit === undefined
        ? 'warn'
        : meets(limit)
          ? target === undefined
            ? 'pass'
            : 'warn'
          : 'fail';
  return {
    state,
    usage: usageOf(value),
    ...(target !== undefined && limit !== undefined ? { targetUsage: usageOf(target) } : {}),
  };
};

/** The harness scores 1 at every target and 0.5 at every limit, so the same three states apply to a score. */
export const scoreState = (score: number): BudgetState => (score >= 0.9 ? 'pass' : score >= 0.5 ? 'warn' : 'fail');

export type BudgetRow = {
  name: string;
  /** Named in the row when the list spans stages. */
  stage?: string;
  metric: Metric;
  budget?: Budget;
};

/** Every metric of a test and its stages, or of one stage. */
const rowsOf = ({ metrics, stages = [] }: TestResult, stage: string | undefined): BudgetRow[] => {
  const sources =
    stage === undefined
      ? [{ metrics }, ...stages.map(({ name, metrics }) => ({ stage: name, metrics }))]
      : stages.filter(({ name }) => name === stage).map(({ metrics }) => ({ metrics }));
  return sources.flatMap(({ metrics, ...of }): BudgetRow[] =>
    Object.entries(metrics).map(([name, metric]) => {
      const budget = budgetOf(metric);
      return { name, metric, ...of, ...(budget ? { budget } : {}) };
    }),
  );
};

const isMissed = ({ budget }: BudgetRow) => budget !== undefined && budget.state !== 'pass';

const bySeverity = (left: BudgetRow, right: BudgetRow) => (right.budget?.usage ?? 0) - (left.budget?.usage ?? 0);

export type Budgets = {
  budgeted: BudgetRow[];
  /** Those worth a row: all of a chosen stage; over the whole test, its own and the ones its stages missed. */
  listed: BudgetRow[];
  met: number;
  /** The metrics of the test, or of the chosen stage, that have no budget. */
  plain: BudgetRow[];
};

/** How a test, or one stage of it, did against its budgets. */
export const budgetsOf = (test: TestResult | undefined, stage?: string): Budgets => {
  const rows = test ? rowsOf(test, stage) : [];
  const budgeted = rows.filter(({ budget }) => budget);
  return {
    budgeted,
    listed:
      stage === undefined
        ? budgeted.filter((row) => row.stage === undefined || isMissed(row)).sort(bySeverity)
        : budgeted,
    met: budgeted.filter((row) => !isMissed(row)).length,
    plain: rows.filter(({ budget, stage: of }) => !budget && of === undefined),
  };
};
