//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import path from 'node:path';

import { type Budget, type Measurement } from '@dxos/perf-harness/score';

/** One benchmark's latency, in ms; tinybench reports the mean only when it has no median. */
const Latency = Schema.Struct({
  p50: Schema.optional(Schema.Number),
  mean: Schema.Number,
  rme: Schema.Number,
});

/** The parts of the `vitest bench --reporter=json` report the scorer reads; anything else in the file is ignored. */
export const BenchJsonReport = Schema.Struct({
  testResults: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      assertionResults: Schema.Array(
        Schema.Struct({
          ancestorTitles: Schema.Array(Schema.String),
          benchmarks: Schema.Array(
            Schema.Struct({
              tasks: Schema.Array(Schema.Struct({ name: Schema.String, latency: Latency })),
            }),
          ),
        }),
      ),
    }),
  ),
});
export type BenchJsonReport = Schema.Schema.Type<typeof BenchJsonReport>;

/** The file a benchmark lives in, without directory or `.bench.ts`: the group it scores under. */
const fileGroup = (filepath: string): string => path.basename(filepath).replace(/\.bench\.[cm]?[jt]s$/, '');

/** The stable id a benchmark's budget is filed under and its dashboard series is named by. */
export const benchmarkId = (filepath: string, suitePath: ReadonlyArray<string>, name: string): string =>
  [fileGroup(filepath), ...suitePath, name].join(' > ');

type BenchRow = { id: string; group: string; median?: number; mean: number; rme: number };

/** Every benchmark task in the report, with the describe path it ran under. */
const rows = (report: BenchJsonReport): BenchRow[] =>
  report.testResults.flatMap(({ name: filepath, assertionResults }) =>
    assertionResults.flatMap(({ ancestorTitles, benchmarks }) =>
      benchmarks.flatMap(({ tasks }) =>
        tasks.map(({ name, latency }) => ({
          id: benchmarkId(filepath, ancestorTitles, name),
          group: fileGroup(filepath),
          median: latency.p50,
          mean: latency.mean,
          rme: latency.rme,
        })),
      ),
    ),
  );

/**
 * One measurement per benchmark: its median time in ms, which a slow outlier iteration cannot drag
 * the way it drags the mean.
 */
export const toMeasurements = (report: BenchJsonReport): Measurement[] =>
  rows(report).map(({ id, group, median, mean }) => ({ id, group, value: median ?? mean }));

export type CalibrateOptions = {
  /** Multiple of the measured value the target sits at. */
  headroom: number;
  /** Multiple of the target the limit sits at, before widening for noise. */
  band: number;
};

/**
 * Proposes a budget per measurement: the target a little above what was measured, and the limit a
 * band above that, widened by the row's own relative margin of error so a noisy row is not scored
 * on its noise. A proposal to review, not a verdict: the values come from one run on one machine.
 */
export const proposeBudgets = (
  report: BenchJsonReport,
  { headroom, band }: CalibrateOptions,
): Record<string, Budget> => {
  const budgets: Record<string, Budget> = {};
  for (const { id, median, mean, rme } of rows(report)) {
    const value = median ?? mean;
    const target = Number((value * headroom).toPrecision(3));
    const width = Math.max(band, 1 + (3 * rme) / 100);
    budgets[id] = { target, limit: Number((target * width).toPrecision(3)), unit: 'ms' };
  }
  return budgets;
};
