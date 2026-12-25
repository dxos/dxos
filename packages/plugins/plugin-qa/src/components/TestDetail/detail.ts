//
// Copyright 2026 DXOS.org
//

import {
  type Cell,
  type History,
  type Machine,
  type MetricInfo,
  type RunDetail,
  type RunSummary,
  type TestError,
  type TestResult,
  metricValues,
  testId,
} from '@dxos/qa';

export type StageCell = { name: string; cell: Cell };

/** One test in one run: from its history, and from the run's reports once they are read. */
export type RunView = {
  run: RunSummary;
  cell: Cell;
  stages: readonly StageCell[];
  error?: TestError;
  /** Present once the run is read: budgets, stage offsets, artifacts, file and flows. */
  test?: TestResult;
  machine?: Machine;
};

const toCell = ({
  status,
  score,
  durationMs,
  metrics,
}: Pick<TestResult, 'status' | 'durationMs' | 'metrics'> & { score?: number }): Cell => ({
  status,
  ...(score === undefined ? {} : { score }),
  durationMs,
  metrics: metricValues(metrics),
});

/** Undefined when the test did not run in that run. */
export const viewOf = (history: History, detail?: RunDetail, runId?: string): RunView | undefined => {
  const selectedId = runId ?? history.entries.at(0)?.run.run.id;
  const entry = history.entries.find(({ run }) => run.run.id === selectedId);
  const report =
    detail?.run.run.id === selectedId
      ? detail?.reports.find(({ tests }) => tests.some((test) => testId(test) === history.testId))
      : undefined;
  const test = report?.tests.find((test) => testId(test) === history.testId);
  const full = test && report ? { test, machine: report.machine } : {};
  if (entry) {
    // A row's error is cut short, so the report's own replaces it.
    const error = test?.error ?? (entry.error ? { message: entry.error } : undefined);
    return { run: entry.run, cell: entry.cell, stages: entry.stages, ...(error ? { error } : {}), ...full };
  }
  // The newest runs reach the history some minutes after their reports can be read.
  return detail && test
    ? {
        run: detail.run,
        cell: toCell(test),
        stages: (test.stages ?? []).map((stage) => ({ name: stage.name, cell: toCell(stage) })),
        ...(test.error ? { error: test.error } : {}),
        ...full,
      }
    : undefined;
};

/** Below this, run-to-run noise looks the same as a change. */
const NOISE = 0.1;

export type Change = { ratio: number; verdict: 'better' | 'worse' | 'same' };

/** The change from one value to the next, and whether it is more than noise. */
export const changeOf = (value?: number, previous?: number, { direction }: MetricInfo = {}): Change | undefined => {
  if (value === undefined || previous === undefined || previous === 0) {
    return undefined;
  }
  const ratio = (value - previous) / previous;
  if (Math.abs(ratio) < NOISE) {
    return { ratio, verdict: 'same' };
  }
  return { ratio, verdict: ratio > 0 === (direction === 'higher') ? 'better' : 'worse' };
};

const DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const MOMENT = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const formatWith = (format: Intl.DateTimeFormat, value: string): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : format.format(date);
};

export const formatDay = (value: string): string => formatWith(DAY, value);
export const formatMoment = (value: string): string => formatWith(MOMENT, value);

export const formatPercent = (ratio: number, signed = false): string => {
  const percent = Math.round(ratio * 100);
  return `${signed && percent > 0 ? '+' : percent < 0 ? '−' : ''}${Math.abs(percent)}%`;
};

/** A score is a ratio already, so its change is a difference and not a percentage. */
export const formatScoreChange = (change: number): string => `${change < 0 ? '−' : '+'}${Math.abs(change).toFixed(2)}`;

export const formatOffset = (offsetMs: number): string => {
  const seconds = Math.floor(offsetMs / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};
