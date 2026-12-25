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

/** The middle value, so a single bad run does not move it; undefined for no values. */
export const medianOf = (values: readonly (number | undefined)[]): number | undefined => {
  const sorted = values.filter((value) => value !== undefined).sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 || sorted.length === 0 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** The runs that count as "now"; a median over them, so one slow run is not a trend. */
export const RECENT_RUNS = 5;

/** Fewer earlier runs than this do not say what is normal. */
const MIN_EARLIER = 3;

/** Below this, run-to-run noise on CI looks the same as a change. */
const NOISE = 0.1;

/** Two standard deviations, estimated from the median absolute deviation. */
const SPREAD = 2 * 1.4826;

/** What was normal before the latest runs, and how far a value strays from it by noise alone. */
export type Baseline = { median: number; low: number; high: number };

export const baselineOf = (values: readonly (number | undefined)[], { unit }: MetricInfo): Baseline | undefined => {
  const earlier = values.filter((value) => value !== undefined).slice(0, -RECENT_RUNS);
  const median = medianOf(earlier);
  if (earlier.length < MIN_EARLIER || median === undefined) {
    return undefined;
  }
  // Deviations from the median, not the mean, so a regression already under way does not widen its own band.
  const deviation = medianOf(earlier.map((value) => Math.abs(value - median))) ?? 0;
  const spread = Math.max(deviation * SPREAD, unit === 'ratio' ? NOISE / 2 : Math.abs(median) * NOISE);
  return { median, low: median - spread, high: median + spread };
};

/** A change with its sign: a difference for a score, a percentage for anything else. */
export const formatChange = (change: number, { unit }: MetricInfo): string => {
  const text = unit === 'ratio' ? Math.abs(change).toFixed(2) : `${Math.round(Math.abs(change) * 100)}%`;
  return `${Number.parseFloat(text) === 0 ? '±' : change > 0 ? '+' : '−'}${text}`;
};

export type TrendDirection = 'better' | 'worse' | 'flat';

export type Trend = {
  direction: TrendDirection;
  /** The change from the earlier runs to the latest ones, as a ratio of the earlier; absent when they were zero. */
  change?: number;
};

/** Whether the latest runs are outside the noise of the ones before them, and which way. */
export const trendOf = (values: readonly (number | undefined)[], info: MetricInfo): Trend => {
  const baseline = baselineOf(values, info);
  const now = medianOf(values.filter((value) => value !== undefined).slice(-RECENT_RUNS));
  if (!baseline || now === undefined) {
    return { direction: 'flat' };
  }
  const { median, low, high } = baseline;
  // A score is already a ratio, so its change is the difference: 0.10 to 0.12 is not a 20% improvement.
  const change = info.unit === 'ratio' ? now - median : median === 0 ? undefined : (now - median) / median;
  if (change === undefined || (now >= low && now <= high)) {
    return { direction: 'flat', ...(change === undefined ? {} : { change }) };
  }
  const improved = info.direction === 'higher' ? change > 0 : change < 0;
  return { direction: improved ? 'better' : 'worse', change };
};

/** Two runs, by index: the last that was as before, absent when none was, and the first that was not. */
export type Turn = { before?: number; at: number };

/** Where values left what was normal and did not come back; undefined when the trend is flat or it cannot be told. */
export const turnOf = (values: readonly (number | undefined)[], info: MetricInfo): Turn | undefined => {
  const baseline = baselineOf(values, info);
  const { direction, change = 0 } = trendOf(values, info);
  if (!baseline || direction === 'flat') {
    return undefined;
  }
  const measured = values.flatMap((value, index) => (value === undefined ? [] : [{ value, index }]));
  const strays = ({ value }: { value: number }) => (change > 0 ? value > baseline.high : value < baseline.low);
  // Two in a row, since a single normal run among slow ones is noise and not a recovery.
  const lastNormal = measured.findLastIndex((run, index) => index > 0 && !strays(run) && !strays(measured[index - 1]));
  const first = measured.findIndex((run, index) => index > lastNormal && strays(run));
  return first < 0
    ? undefined
    : { at: measured[first].index, ...(first > 0 ? { before: measured[first - 1].index } : {}) };
};

/** A trend line needs more points than a straight line through them would. */
const MIN_FITTED = 5;

/** The share of the runs that shape the line at one run: enough to smooth noise, few enough to show a step. */
const SPAN = 0.5;

/** With fewer neighbors the line follows the noise of a test that has only run a few times. */
const MIN_NEIGHBORS = 10;

/** The trend at one run, and how far runs around it stray: two standard deviations either way. */
export type TrendPoint = { value: number; low: number; high: number };

/**
 * A smooth line through noisy values and the variance around it, from the first value to the last and across gaps;
 * empty when there are too few to tell a trend from noise. Each point is a line fitted to its neighbors (LOESS).
 */
export const trendLineOf = (
  values: readonly (number | undefined)[],
  { unit }: MetricInfo,
): readonly (TrendPoint | undefined)[] => {
  const fitted = values.flatMap((value, index) => (value === undefined ? [] : [{ index, value }]));
  if (fitted.length < MIN_FITTED) {
    return [];
  }
  const neighbors = Math.min(fitted.length, Math.max(MIN_NEIGHBORS, Math.ceil(fitted.length * SPAN)));
  const weightsAt = (at: number): number[] => {
    const distances = fitted.map(({ index }) => Math.abs(index - at));
    const reach = [...distances].sort((left, right) => left - right)[neighbors - 1] + 1;
    return distances.map((distance) => (distance < reach ? (1 - (distance / reach) ** 3) ** 3 : 0));
  };
  const meanOf = (weights: readonly number[], read: (index: number) => number): number =>
    weights.reduce((sum, weight, index) => sum + weight * read(index), 0) /
    weights.reduce((sum, weight) => sum + weight, 0);
  const lineAt = (at: number): number => {
    const weights = weightsAt(at);
    const middle = meanOf(weights, (index) => fitted[index].index);
    const mean = meanOf(weights, (index) => fitted[index].value);
    const spread = meanOf(weights, (index) => (fitted[index].index - middle) ** 2);
    const slope = meanOf(weights, (index) => (fitted[index].index - middle) * (fitted[index].value - mean)) / spread;
    return mean + slope * (at - middle);
  };

  const squares = fitted.map(({ index, value }) => (value - lineAt(index)) ** 2);
  const floor = fitted.every(({ value }) => value >= 0) ? 0 : Number.NEGATIVE_INFINITY;
  const ceiling = unit === 'ratio' ? 1 : Number.POSITIVE_INFINITY;
  const clamp = (value: number) => Math.min(ceiling, Math.max(floor, value));
  const [first, last] = [fitted[0].index, fitted[fitted.length - 1].index];
  return values.map((_, at) => {
    if (at < first || at > last) {
      return undefined;
    }
    const value = lineAt(at);
    const deviation = Math.sqrt(meanOf(weightsAt(at), (index) => squares[index]));
    return { value: clamp(value), low: clamp(value - 2 * deviation), high: clamp(value + 2 * deviation) };
  });
};
