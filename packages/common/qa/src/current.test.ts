//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import { countCurrent, lastResults, mergeLastResults, withoutRemoved } from './current.ts';
import { type TestRow, toRows } from './matrix.ts';
import { makeMemoryClient, seedDemo, seedReports } from './testing/seed.ts';

const reports = seedReports();
const [template] = reports.flatMap(toRows);

const day = (date: number, time = '04:00:00.000') => `2026-12-${String(date).padStart(2, '0')}T${time}Z`;

const makeRow = (test: string, run: string, startedAt: string, row: Partial<TestRow> = {}): TestRow => ({
  ...template,
  test_id: test,
  run_id: run,
  report_id: `${run}-${startedAt}`,
  run_started_at: startedAt,
  kind: 'unit',
  stage: '',
  file: 'a.test.ts',
  variant: null,
  status: 'passed',
  ...row,
});

const existing = (rows: readonly TestRow[]) =>
  withoutRemoved(lastResults(rows))
    .map(({ testId }) => testId)
    .sort();

describe('withoutRemoved', () => {
  test('a test goes once its file ran again without it', ({ expect }) => {
    const rows = [
      makeRow('kept', 'first', day(1)),
      makeRow('renamed', 'first', day(1), { status: 'failed' }),
      makeRow('kept', 'second', day(2)),
    ];
    expect(existing(rows)).toEqual(['kept']);
    expect(countCurrent(lastResults(rows))).toEqual({
      counts: { passed: 1, failed: 0, flaky: 0, skipped: 0 },
      newestAt: day(2),
    });
  });

  test('a test stays when only other files, kinds or browsers ran', ({ expect }) => {
    const rows = [
      makeRow('a', 'first', day(1)),
      makeRow('other file', 'second', day(2), { file: 'b.test.ts' }),
      makeRow('other kind', 'second', day(2), { kind: 'browser' }),
      makeRow('other browser', 'second', day(2), { variant: 'firefox' }),
    ];
    expect(existing(rows)).toEqual(['a', 'other browser', 'other file', 'other kind']);
  });

  test('the parts of one run start apart and hold a file together', ({ expect }) => {
    const rows = [
      makeRow('one', 'run', day(1, '04:12:53.000')),
      makeRow('two', 'run', day(1, '04:14:47.000')),
      // Started between the two parts, so by the time of a part alone it would be newer than the first.
      makeRow('one', 'overlapping', day(1, '04:13:00.000')),
      makeRow('two', 'overlapping', day(1, '04:13:00.000')),
    ];
    expect(existing(rows.slice(0, 2))).toEqual(['one', 'two']);
    expect(existing(rows)).toEqual(['one', 'two']);
  });

  test('a test without a file stays', ({ expect }) => {
    const rows = [makeRow('old', 'first', day(1), { file: null }), makeRow('new', 'second', day(2), { file: null })];
    expect(existing(rows)).toEqual(['new', 'old']);
  });
});

describe('lastResults', () => {
  test('the last run decides, and attempts that disagree are flaky', ({ expect }) => {
    const rows = [
      makeRow('a', 'first', day(1), { status: 'failed' }),
      makeRow('a', 'second', day(2), { status: 'failed' }),
      makeRow('a', 'second', day(2, '05:00:00.000'), { status: 'passed' }),
      makeRow('a', 'second', day(2), { stage: 'a stage', status: 'failed' }),
    ];
    expect(lastResults(rows)).toEqual([
      { testId: 'a', kind: 'unit', file: 'a.test.ts', status: 'flaky', runStartedAt: day(2) },
    ]);
  });

  test('the parts of a period give the same as the whole', ({ expect }) => {
    const rows = reports.flatMap(toRows);
    const [before, after] = [
      rows.filter((row) => row.run_started_at < day(10)),
      rows.filter((row) => row.run_started_at >= day(10)),
    ].map(lastResults);
    const whole = countCurrent(lastResults(rows));
    expect(countCurrent(mergeLastResults(before, after))).toEqual(whole);
    expect(countCurrent(mergeLastResults(after, before))).toEqual(whole);
  });
});

describe('getCurrentCounts', () => {
  test('counts the tests of the last days on the branch, without demos', async ({ expect }) => {
    const client = makeMemoryClient([...reports, seedDemo(reports)]);
    const read = (query: Parameters<typeof client.getCurrentCounts>[0]) =>
      EffectEx.runPromise(client.getCurrentCounts(query));
    const current = await read({ branch: 'main' });
    const last = Date.parse(reports[reports.length - 1].run.startedAt);
    const recent = reports.filter(({ run }) => Date.parse(run.startedAt) > last - 7 * 24 * 60 * 60 * 1000);
    expect(current).toMatchObject({ ...countCurrent(lastResults(recent.flatMap(toRows))), days: 7, truncated: false });
    expect(current.counts.passed).toBeGreaterThan(0);
    const none = await read({ branch: 'none' });
    expect(none.counts).toEqual({ passed: 0, failed: 0, flaky: 0, skipped: 0 });
    expect(none).not.toHaveProperty('newestAt');
  });
});
