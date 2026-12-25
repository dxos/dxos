//
// Copyright 2026 DXOS.org
//

import { type MetricInfo } from '@dxos/qa';

/** How far a value is from what its row usually shows: negative is worse, positive is better, 0 is within noise. */
export type Heat = -3 | -2 | -1 | 0 | 1 | 2 | 3;

/** Differences in score at which a cell takes the next tint. */
const RATIO_STEPS = [0.08, 0.2, 0.4] as const;

/** Factors at which any other measure does; the first is above what CI noise alone produces. */
const FACTOR_STEPS = [1.25, 1.5, 2] as const;

const WORSE: readonly Heat[] = [0, -1, -2, -3];
const BETTER: readonly Heat[] = [0, 1, 2, 3];

/** What a row usually shows: the median, so a single bad run does not move it. */
export const typicalOf = (values: readonly (number | undefined)[]): number | undefined => {
  const sorted = values.filter((value) => value !== undefined).sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length === 0) {
    return undefined;
  }
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

export const heatOf = (
  value: number | undefined,
  typical: number | undefined,
  { unit, direction }: MetricInfo,
): Heat => {
  if (value === undefined || typical === undefined || value === typical) {
    return 0;
  }
  const higher = value > typical;
  const steps = unit === 'ratio' ? RATIO_STEPS : FACTOR_STEPS;
  const distance = unit === 'ratio' ? Math.abs(value - typical) : Math.max(value, typical) / Math.min(value, typical);
  const level = steps.filter((step) => distance >= step).length;
  return (higher === (direction === 'higher') ? BETTER : WORSE)[level];
};

/** A scale around the usual value, so noise is not drawn as a cliff. */
export const domainOf = (values: readonly (number | undefined)[], { unit }: MetricInfo): readonly [number, number] => {
  const typical = typicalOf(values) ?? 0;
  const present = values.filter((value) => value !== undefined);
  return unit === 'ratio' ? [0, 1] : [Math.min(typical * 0.5, ...present), Math.max(typical * 1.5, ...present)];
};
