//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import { type TestRow, toRows } from './matrix.ts';
import { makeMemoryClient, seedDemo, seedReports } from './testing/seed.ts';
import { mergeTotals, statusOfRun, totalTests } from './totals.ts';

const reports = seedReports();
const rows = [...reports, seedDemo(reports)].flatMap(toRows);
const totalOf = (title: string, from: readonly TestRow[] = rows) =>
  totalTests(from).find(({ path }) => path.at(-1) === title);

describe('totalTests', () => {
  test('counts the runs of each test and leaves its stages out', ({ expect }) => {
    const totals = totalTests(rows);
    expect(totals).toHaveLength(new Set(rows.map(({ test_id }) => test_id)).size);
    expect(totalOf('resumes from a stored cursor')?.counts).toEqual({ passed: 25, failed: 5, flaky: 0, skipped: 0 });
    // The performance job was missing from one run, and each of its tests has several stages.
    expect(totalOf('Chat turn')?.counts.passed).toBe(29);
  });

  test('the last result is that of the newest run, with the error when it failed', ({ expect }) => {
    expect(totalOf('sends a reply')?.last).toEqual({
      status: 'failed',
      startedAt: '2026-12-24T02:00:00.000Z',
      error: expect.stringContaining('TimeoutError'),
    });
    expect(totalOf('resumes from a stored cursor')?.last).toEqual({
      status: 'passed',
      startedAt: '2026-12-24T02:00:00.000Z',
    });
  });

  test('a test that every run skipped has no duration', ({ expect }) => {
    const skipped = totalOf('rebuilds after a schema change');
    expect(skipped?.counts).toEqual({ passed: 0, failed: 0, flaky: 0, skipped: 30 });
    expect(skipped).not.toHaveProperty('durationMs');
  });

  test('two attempts at a run count once, as flaky when they disagree', ({ expect }) => {
    const [row] = rows;
    const retried = totalTests([
      { ...row, status: 'failed', duration_ms: 10 },
      { ...row, report_id: 'second', status: 'passed', duration_ms: 20 },
    ]);
    expect(retried).toMatchObject([
      { counts: { passed: 0, failed: 0, flaky: 1, skipped: 0 }, durationMs: 15, last: { status: 'flaky' } },
    ]);
    expect(statusOfRun(['failed', 'failed'])).toBe('failed');
    expect(statusOfRun(['skipped', 'passed'])).toBe('passed');
    expect(statusOfRun(['skipped'])).toBe('skipped');
  });
});

describe('mergeTotals', () => {
  test('the parts of a period add up to the whole', ({ expect }) => {
    const boundary = '2026-12-10T00:00:00.000Z';
    const before = totalTests(rows.filter((row) => row.run_started_at < boundary));
    const after = totalTests(rows.filter((row) => row.run_started_at >= boundary));
    const withoutDuration = (totals: ReturnType<typeof totalTests>) => totals.map(({ durationMs: _, ...rest }) => rest);
    const whole = totalTests(rows);
    for (const merged of [mergeTotals(before, after), mergeTotals(after, before)]) {
      expect(withoutDuration(merged)).toEqual(withoutDuration(whole));
      merged.forEach(({ durationMs = 0 }, index) => expect(durationMs).toBeCloseTo(whole[index].durationMs ?? 0, 1));
    }
  });
});

describe('getTestTotals', () => {
  const client = makeMemoryClient(reports);

  test('counts only the runs since the time, on the branch', async ({ expect }) => {
    const read = (query: Parameters<typeof client.getTestTotals>[0]) =>
      EffectEx.runPromise(client.getTestTotals(query));
    const all = await read({ since: '2026-11-01T00:00:00Z' });
    const week = await read({ since: '2026-12-18T02:00:00.000Z', branch: 'main' });
    const runsOf = ({ tests }: typeof all) => Math.max(...tests.map(({ counts }) => counts.passed));
    expect(runsOf(all)).toBe(30);
    expect(runsOf(week)).toBe(7);
    expect(week.truncated).toBe(false);
    expect((await read({ since: '2026-11-01T00:00:00Z', branch: 'none' })).tests).toEqual([]);
  });
});
