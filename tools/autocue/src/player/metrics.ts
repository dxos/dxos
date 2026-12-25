//
// Copyright 2026 DXOS.org
//

import { type Metrics, type TestResult } from '@dxos/qa';

import { type Chapter } from './types.ts';

export type MetricsBlock = {
  name: string;
  /** The chapter the stage was recorded as; absent for the whole flow, and for a stage that is not on camera. */
  chapter?: number;
  durationMs: number;
  score?: number;
  metrics: Metrics;
};

const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** The whole flow, then its stages; a stage and its chapter are named after the same step of the flow. */
export const metricsBlocks = (result: TestResult, chapters: readonly Chapter[]): MetricsBlock[] => [
  {
    name: result.path.at(-1) ?? 'Flow',
    durationMs: result.durationMs,
    score: result.score,
    metrics: result.metrics,
  },
  ...(result.stages ?? []).map(({ name, durationMs, score, metrics }) => {
    const chapter = chapters.findIndex(({ title }) => normalize(title) === normalize(name));
    return { name, durationMs, score, metrics, ...(chapter >= 0 ? { chapter } : {}) };
  }),
];
