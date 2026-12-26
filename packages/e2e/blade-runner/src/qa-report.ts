//
// Copyright 2026 DXOS.org
//

import fs from 'node:fs';
import path from 'node:path';

import { log } from '@dxos/log';
import { type Metric, type TestResult } from '@dxos/qa';

const REPORTS = path.resolve(import.meta.dirname, '../../../../test-results/qa-reports');

const PACKAGE = '@dxos/blade-runner';

export type PlanOutcome = Pick<TestResult, 'kind' | 'file' | 'durationMs' | 'stages'> & {
  /** The plan, then what it checked. */
  path: readonly string[];
  /** The deployment, since runs against two of them are not comparable. */
  variant: string;
  ok: boolean;
  error?: string;
  startedAt: number;
  /** One without a value was not measured. */
  metrics: Record<string, Omit<Metric, 'value'> & { value: number | undefined }>;
};

export const toTestResult = ({ ok, error, startedAt, metrics, ...outcome }: PlanOutcome): TestResult => ({
  ...outcome,
  path: [PACKAGE, ...outcome.path],
  status: ok ? 'passed' : 'failed',
  startedAt: new Date(startedAt).toISOString(),
  score: ok ? 1 : 0,
  metrics: Object.fromEntries(
    Object.entries(metrics).flatMap(([name, { value, ...info }]) =>
      value === undefined ? [] : [[name, { ...info, value }]],
    ),
  ),
  ...(ok ? {} : { error: { message: error ?? 'The plan did not finish.' } }),
});

/** Leaves the outcome of a plan where `qa push` finds it. */
export const writeQaReport = (name: string, outcome: PlanOutcome): void => {
  try {
    fs.mkdirSync(REPORTS, { recursive: true });
    fs.writeFileSync(
      path.join(REPORTS, `blade-runner.${name}.json`),
      JSON.stringify({ tests: [toTestResult(outcome)] }),
    );
  } catch (err) {
    // Recording a run must cost neither its verdict nor the cleanup that follows.
    log.warn('could not write the QA report', { err });
  }
};
