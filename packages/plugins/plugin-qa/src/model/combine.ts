//
// Copyright 2026 DXOS.org
//

import { type Cell, type MetricInfo } from '@dxos/qa';

/** How the values of a metric in several stages make one: a cost adds up, a level is its worst, a rate is averaged. */
export type Combination = 'sum' | 'max' | 'mean';

const RATE = /(^per|Per)[A-Z]|\bper\b|\b(avg|average|mean)\b|(Avg|Average|Mean)([A-Z]|$)/;

/** What is there at a moment rather than spent over time, by the names the harnesses give it. */
const LEVEL = /peak|worst|max|memory|heap|footprint|rss|\blag|p\d\d\b|domNodes|listeners/i;

/** By the unit, then by the name, since a metric does not say what it is. */
export const combinationOf = (name: string, { unit }: MetricInfo): Combination =>
  unit === 'ratio' || unit === 'ops/s' || RATE.test(name) ? 'mean' : LEVEL.test(name) ? 'max' : 'sum';

const combine = (values: readonly number[], combination: Combination): number => {
  const sum = values.reduce((total, value) => total + value, 0);
  switch (combination) {
    case 'sum':
      return sum;
    case 'max':
      return Math.max(...values);
    case 'mean':
      return sum / values.length;
  }
};

/** A test's metrics with those that only its stages measured, combined over them. What the test measured itself wins. */
export const withStageMetrics = (
  cell: Cell,
  stages: readonly (Cell | null | undefined)[],
  metrics: Readonly<Record<string, MetricInfo>>,
): Cell => {
  const measured = new Map<string, number[]>();
  for (const stage of stages) {
    for (const [name, value] of Object.entries(stage?.metrics ?? {})) {
      if (!(name in cell.metrics)) {
        measured.set(name, [...(measured.get(name) ?? []), value]);
      }
    }
  }
  if (measured.size === 0) {
    return cell;
  }
  const combined = [...measured].map(([name, values]) => [
    name,
    combine(values, combinationOf(name, metrics[name] ?? {})),
  ]);
  return { ...cell, metrics: { ...Object.fromEntries(combined), ...cell.metrics } };
};
