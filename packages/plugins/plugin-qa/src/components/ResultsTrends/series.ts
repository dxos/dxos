//
// Copyright 2026 DXOS.org
//

import { type Cell, type MetricInfo } from '@dxos/qa';

import { type Measure, type ResultNode, formatValue, valueOf } from '#model';

/** The runs that count as "now", as `trendOf` splits them, so a band and a trend agree on what came before. */
export const RECENT_RUNS = 5;

const MIN_EARLIER = 3;

/** A band narrower than what `trendOf` calls noise would flag runs that the verdict calls steady. */
const NOISE = 0.1;

/** Two standard deviations, estimated from the median absolute deviation. */
const SPREAD = 2 * 1.4826;

export type Baseline = { median: number; low: number; high: number };

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** The median of the earlier runs and their spread; absent when there are too few to call normal. */
export const baselineOf = (values: readonly (number | undefined)[], { unit }: MetricInfo): Baseline | undefined => {
  const earlier = values.filter((value) => value !== undefined).slice(0, -RECENT_RUNS);
  if (earlier.length < MIN_EARLIER) {
    return undefined;
  }
  const middle = median(earlier);
  // Deviations from the median, not the mean, so a regression already under way does not widen its own band.
  const deviation = median(earlier.map((value) => Math.abs(value - middle)));
  const spread = Math.max(deviation * SPREAD, unit === 'ratio' ? NOISE / 2 : Math.abs(middle) * NOISE);
  return { median: middle, low: middle - spread, high: middle + spread };
};

/** The difference for a ratio, a relative change for the rest; absent when it was zero before. */
export const changeOf = (value: number, before: number, { unit }: MetricInfo): number | undefined =>
  unit === 'ratio' ? value - before : before === 0 ? undefined : (value - before) / before;

export const formatChange = (change: number, { unit }: MetricInfo): string => {
  const text = unit === 'ratio' ? Math.abs(change).toFixed(2) : `${Math.round(Math.abs(change) * 100)}%`;
  const isZero = Number.parseFloat(text) === 0;
  return `${isZero ? '±' : change > 0 ? '+' : '−'}${text}`;
};

const STEP_LIMITS = [Math.sqrt(2), Math.sqrt(10), Math.sqrt(50)];

/** Steps of 1, 2 or 5 inside the domain. */
export const ticksOf = ([min, max]: readonly [number, number], count: number): number[] => {
  const rough = (max - min) / count;
  if (!(rough > 0)) {
    return [min];
  }
  const power = 10 ** Math.floor(Math.log10(rough));
  // The nearest step on a log scale; rounding up would leave a short axis with a single tick.
  const step = power * ([1, 2, 5].find((factor, index) => rough / power < STEP_LIMITS[index]) ?? 10);
  const first = Math.ceil(min / step);
  const last = Math.floor(max / step + 1e-9);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => (first + index) * step);
};

/** The scale of a chart: every value and the band, never so tight that noise fills the plot. */
export const domainOf = (
  values: readonly (number | undefined)[],
  baseline: Baseline | undefined,
  { unit }: MetricInfo,
): readonly [min: number, max: number] => {
  if (unit === 'ratio') {
    return [0, 1];
  }
  const present = [
    ...values.filter((value) => value !== undefined),
    ...(baseline ? [baseline.low, baseline.high] : []),
  ];
  if (present.length === 0) {
    return [0, 1];
  }
  const min = Math.min(...present);
  const max = Math.max(...present);
  const middle = (min + max) / 2;
  const span = Math.max((max - min) * 1.1, Math.abs(middle) * 0.5) || 1;
  const low = middle - span / 2;
  // A duration below zero is not a value the axis may offer.
  return min >= 0 && low < 0 ? [0, span] : [low, low + span];
};

/** The tick's text, in full where the short form would name two ticks alike. */
export const formatTicks = (ticks: readonly number[], info: MetricInfo): string[] => {
  const labels = ticks.map((tick) => formatValue(tick, info));
  return new Set(labels).size === labels.length ? labels : ticks.map((tick) => tick.toLocaleString());
};

export const seriesOf = (node: ResultNode, measure: Measure): (number | undefined)[] =>
  node.cells.map((cell: Cell | null) => valueOf(cell, measure));
