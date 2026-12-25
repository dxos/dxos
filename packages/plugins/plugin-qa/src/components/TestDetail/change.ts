//
// Copyright 2026 DXOS.org
//

import {
  type CommitHistory,
  type History,
  type Metrics,
  type RunSummary,
  type Suspects,
  type TestResult,
  type TestStatus,
  type Turn,
  failureTurn,
  suspectsOf,
} from '@dxos/qa';

import { type Measure, infoOf, trendOf, turnOf, valueOf, withStageMetrics } from '#model';

export const CHARTED = ['durationMs', 'score'] as const;
export type Charted = (typeof CHARTED)[number];

/** A run of the test, or of one stage of it, as the chart draws it. */
export type HistoryPoint = {
  run: RunSummary;
  status: TestStatus;
  /** Absent when it was skipped. */
  value?: number;
};

/** A test's own metrics, and those of its stages for what their numbers mean. */
const metricsOf = (test: TestResult | undefined): Metrics =>
  Object.assign({}, ...(test?.stages ?? []).map(({ metrics }) => metrics), test?.metrics);

/** The entries with the metrics that only the stages measured on the test as well, combined over them. */
export const combineStages = (entries: History['entries'], test: TestResult | undefined): History['entries'] => {
  const metrics = metricsOf(test);
  return entries.map((entry) => ({
    ...entry,
    cell: withStageMetrics(
      entry.cell,
      entry.stages.map(({ cell }) => cell),
      metrics,
    ),
  }));
};

/** Oldest first. */
export const pointsOf = (entries: History['entries'], measure: Measure, stage?: string): HistoryPoint[] =>
  entries
    .map(({ run, cell, stages }) => {
      const own = stage === undefined ? cell : (stages.find(({ name }) => name === stage)?.cell ?? null);
      return { run, status: own?.status ?? 'skipped', value: valueOf(own, measure) };
    })
    .reverse();

/** The metrics of a test, or of one stage of it, that enough runs measured for a chart to say more than the number. */
export const chartedMetrics = (test: TestResult | undefined, entries: History['entries'], stage?: string): Metrics => {
  const metrics = stage === undefined ? metricsOf(test) : test?.stages?.find(({ name }) => name === stage)?.metrics;
  return Object.fromEntries(
    Object.entries(metrics ?? {}).filter(
      ([name]) => pointsOf(entries, name, stage).filter(({ value }) => value !== undefined).length > 1,
    ),
  );
};

/** What happened to the test after the suspects. */
export type Turned = 'failed' | 'worse' | 'better';

export type Change = { suspects?: Suspects; turned?: Turned };

export type ChangeOptions = {
  history: CommitHistory;
  /** Oldest first. */
  points: readonly HistoryPoint[];
  measure: Charted;
  selectedId?: string;
};

/** The change to explain: of the run in view when it failed, or else of the trend, or else the last failure. */
export const changeOf = ({ history, points, measure, selectedId }: ChangeOptions): Change => {
  const between = ({ before, at }: Turn) =>
    suspectsOf(history, before === undefined ? undefined : points[before].run.source, points[at].run.source);
  const info = infoOf(measure, {});
  const values = points.map(({ value }) => value);
  const selected = points.findIndex(({ run }) => run.run.id === selectedId);
  const { direction } = trendOf(values, info);
  const move = points[selected]?.status === 'failed' ? undefined : turnOf(values, info);
  if (move && direction !== 'flat') {
    return { suspects: between(move), turned: direction };
  }
  const failure = failureTurn(points, selected);
  return failure ? { suspects: between(failure), turned: 'failed' } : {};
};
