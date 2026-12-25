//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { TestResult } from '@dxos/qa';

import { type PlanOutcome, toTestResult } from './qa-report.ts';

const outcome: PlanOutcome = {
  path: ['edge-join-latency', 'join a space'],
  variant: 'preview',
  kind: 'perf',
  ok: true,
  startedAt: 0,
  durationMs: 5_000,
  metrics: { synced: { value: 900, unit: 'ms' }, seed: { value: undefined, unit: 'ms' } },
};

describe('toTestResult', () => {
  test('is a result the QA service takes, without what was not measured', ({ expect }) => {
    const result = Schema.decodeUnknownSync(TestResult)(JSON.parse(JSON.stringify(toTestResult(outcome))));
    expect(result).toMatchObject({ path: ['@dxos/blade-runner', ...outcome.path], status: 'passed', score: 1 });
    expect(result.metrics).toEqual({ synced: { value: 900, unit: 'ms' } });
  });

  test('says why a plan failed', ({ expect }) => {
    expect(toTestResult({ ...outcome, ok: false, error: 'no agent' })).toMatchObject({
      status: 'failed',
      score: 0,
      error: { message: 'no agent' },
    });
    expect(toTestResult({ ...outcome, ok: false }).error?.message).toBeTruthy();
  });
});
