//
// Copyright 2026 DXOS.org
//

import { type Cell, type Matrix, type MetricInfo } from '@dxos/qa';

import { type Measure } from './tree.ts';

/** The number a measure reads from a cell. `status` reads the score, which is what a trend of it shows. */
export const valueOf = (cell: Cell | null, measure: Measure): number | undefined => {
  if (!cell || cell.status === 'skipped') {
    return undefined;
  }
  switch (measure) {
    case 'status':
    case 'score':
      return cell.score;
    case 'durationMs':
      return cell.durationMs;
    default:
      return cell.metrics[measure];
  }
};

/** What a measure's numbers mean, for the fixed measures as well as for metrics. */
export const infoOf = (measure: Measure, metrics: Matrix['metrics']): MetricInfo => {
  switch (measure) {
    case 'status':
    case 'score':
      return { unit: 'ratio', direction: 'higher' };
    case 'durationMs':
      return { unit: 'ms' };
    default:
      return metrics[measure] ?? {};
  }
};

const compact = (value: number): string =>
  value >= 1e6
    ? `${(value / 1e6).toFixed(1)}M`
    : value >= 1e4
      ? `${(value / 1e3).toFixed(0)}k`
      : value >= 1e3
        ? `${(value / 1e3).toFixed(1)}k`
        : Number.isInteger(value)
          ? String(value)
          : value.toFixed(value < 10 ? 1 : 0);

/** A value short enough for a grid cell. */
export const formatValue = (value: number | undefined, { unit }: MetricInfo): string => {
  if (value === undefined) {
    return '–';
  }
  switch (unit) {
    case 'ratio':
      return value.toFixed(2);
    case 'ms':
      return value >= 60_000
        ? `${(value / 60_000).toFixed(1)}m`
        : value >= 1_000
          ? `${(value / 1_000).toFixed(1)}s`
          : `${value < 10 ? value.toFixed(1) : Math.round(value)}ms`;
    case 'bytes':
      return value >= 1e9
        ? `${(value / 1e9).toFixed(1)}GB`
        : value >= 1e6
          ? `${(value / 1e6).toFixed(0)}MB`
          : value >= 1e3
            ? `${(value / 1e3).toFixed(0)}kB`
            : `${Math.round(value)}B`;
    case 'µs':
    case 'ns':
      return `${compact(value)}${unit}`;
    case 'ops/s':
      return `${compact(value)}/s`;
    default:
      return compact(value);
  }
};

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

export type TrendDirection = 'better' | 'worse' | 'flat';

export type Trend = {
  direction: TrendDirection;
  /** The change from the earlier runs to the latest ones, as a ratio of the earlier; absent when they were zero. */
  change?: number;
};

/** The runs that count as "now"; a median over them, so one slow run is not a trend. */
const RECENT = 5;

/** Below this, run-to-run noise on CI looks the same as a change. */
const THRESHOLD = 0.1;

const FLAT: Trend = { direction: 'flat' };

/** Whether the latest runs differ from the ones before them, and which way. */
export const trendOf = (values: readonly (number | undefined)[], { unit, direction }: MetricInfo): Trend => {
  const present = values.filter((value) => value !== undefined);
  if (present.length < RECENT + 3) {
    return FLAT;
  }
  const before = median(present.slice(0, -RECENT));
  const now = median(present.slice(-RECENT));
  // A score is already a ratio, so its change is the difference: 0.10 to 0.12 is not a 20% improvement.
  const change = unit === 'ratio' ? now - before : before === 0 ? undefined : (now - before) / before;
  if (change === undefined || Math.abs(change) < (unit === 'ratio' ? THRESHOLD / 2 : THRESHOLD)) {
    return { ...FLAT, ...(change === undefined ? {} : { change }) };
  }
  const improved = direction === 'higher' ? change > 0 : change < 0;
  return { direction: improved ? 'better' : 'worse', change };
};
