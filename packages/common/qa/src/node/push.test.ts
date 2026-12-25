//
// Copyright 2026 DXOS.org
//

import { test } from 'vitest';

import { type TestResult } from '../report.ts';
import { latestOfEach } from './push.ts';

test('a test that two files report is pushed once, as it last ran', ({ expect }) => {
  const result: TestResult = { path: ['a', 'b'], kind: 'unit', status: 'failed', durationMs: 1, score: 0, metrics: {} };
  const early = { ...result, file: 'a.test.ts', startedAt: '2026-12-25T10:00:00.000Z' };
  const late: TestResult = { ...early, status: 'passed', startedAt: '2026-12-25T11:00:00.000Z' };
  const namesake = { ...early, file: 'b.test.ts' };
  expect(latestOfEach([late, early, namesake])).toEqual([late, namesake]);
});
