//
// Copyright 2026 DXOS.org
//

import { type Metric } from '@dxos/qa';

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
