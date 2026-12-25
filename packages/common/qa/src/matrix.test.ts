//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { reportId, testId } from './identity.ts';
import { buildMatrix, summarizeReport, summarizeRun, toRows } from './matrix.ts';
import { RunReport, type TestResult } from './report.ts';
import { seedReports } from './testing/index.ts';

describe('identity', () => {
  test('a test keeps its id when its file moves', ({ expect }) => {
    expect(testId({ path: ['a', 'b'] })).toBe(testId({ path: ['a', 'b'] }));
    expect(testId({ path: ['a', 'b'] })).not.toBe(testId({ path: ['a b'] }));
    expect(testId({ path: ['a'], variant: 'webkit' })).not.toBe(testId({ path: ['a', 'webkit'] }));
  });

  test('a report is identified by run, attempt and shard', ({ expect }) => {
    expect(reportId({ runId: '1' })).toBe(reportId({ runId: '1', attempt: 1 }));
    expect(reportId({ runId: '1', shard: 'a' })).not.toBe(reportId({ runId: '1', shard: 'b' }));
  });
});

describe('seeded reports', () => {
  const reports = seedReports();

  test('match the schema, also after a round trip through JSON', ({ expect }) => {
    for (const report of reports) {
      expect(Schema.decodeUnknownSync(RunReport)(JSON.parse(JSON.stringify(report)))).toEqual(report);
    }
  });

  test('a time without a zone, an empty id and a wrong hash are refused', ({ expect }) => {
    const [report] = reports;
    const decode = Schema.decodeUnknownSync(RunReport);
    expect(() => decode({ ...report, run: { ...report.run, startedAt: '2026-12-25' } })).toThrow(/startedAt/);
    expect(() => decode({ ...report, id: '' })).toThrow(/id/);
    const artifact = { name: 'a', kind: 'log', contentType: 'text/plain', sha256: 'abc', size: 1 };
    expect(() => decode({ ...report, tests: [{ ...report.tests[0], artifacts: [artifact] }] })).toThrow(/sha256/);
  });

  test('a report with a malformed test is refused', ({ expect }) => {
    const [report] = reports;
    const broken = { ...report, tests: [{ ...report.tests[0], status: 'green' }] };
    expect(() => Schema.decodeUnknownSync(RunReport)(broken)).toThrow(/status/);
  });
});

describe('projections', () => {
  const reports = seedReports();

  test('the reports of one run add up', ({ expect }) => {
    const [first, second] = reports;
    expect(first.run.id).toBe(second.run.id);
    const summary = summarizeRun([summarizeReport(first), summarizeReport(second)]);
    const total = Object.values(summary?.counts ?? {}).reduce((sum, count) => sum + count, 0);
    expect(total).toBe(first.tests.length + second.tests.length);
  });

  test('a re-run part of a run replaces the attempt before it', ({ expect }) => {
    const [report] = reports;
    const attempt = (number: number, shard: string, status: TestResult['status']) =>
      summarizeReport({
        ...report,
        shard,
        run: { ...report.run, attempt: number },
        tests: [{ ...report.tests[0], status }],
      });
    const summary = summarizeRun([attempt(1, 'a', 'failed'), attempt(1, 'b', 'passed'), attempt(2, 'a', 'passed')]);
    expect(summary?.counts).toEqual({ passed: 2, failed: 0, flaky: 0, skipped: 0 });
  });

  test('a skipped test is left out of the score', ({ expect }) => {
    const [report] = reports;
    const skipped: TestResult = { ...report.tests[0], status: 'skipped', score: 0 };
    const passed: TestResult = { ...report.tests[0], status: 'passed', score: 1 };
    expect(summarizeRun([summarizeReport({ ...report, tests: [skipped, passed] })])?.score).toBe(1);
    expect(summarizeRun([summarizeReport({ ...report, tests: [skipped] })])?.score).toBeUndefined();
  });

  test('each test is followed by its stages in order, and a missing run is a null cell', ({ expect }) => {
    const perf = reports.flatMap(toRows).filter(({ kind }) => kind === 'perf');
    const byRun = Map.groupBy(reports, ({ run }) => run.id);
    const runs = [...byRun.values()].flatMap((group) => summarizeRun(group.map(summarizeReport)) ?? []);
    const matrix = buildMatrix({ runs, rows: perf, readAt: '' });
    const flow = matrix.rows.filter(({ path }) => path.at(-1) === 'Projects with tasks');
    expect(flow.map(({ stage }) => stage)).toEqual([
      undefined,
      'boot',
      'create project',
      'open project',
      'add tasks',
      'reload',
    ]);
    expect(flow[0].cells.filter((cell) => cell === null)).toHaveLength(1);
  });

  test('a new metric shows for its run and is absent before it', ({ expect }) => {
    const [first, , second] = reports;
    const added = { ...second, tests: [{ ...second.tests[0], metrics: { files: { value: 7 } } }] };
    const runs = [first, added].flatMap((report) => summarizeRun([summarizeReport(report)]) ?? []);
    const matrix = buildMatrix({ runs, rows: [first, added].flatMap(toRows), readAt: '' });
    const row = matrix.rows.find(({ testId: id }) => id === testId(added.tests[0]));
    expect(row?.cells.map((cell) => cell?.metrics.files)).toEqual([undefined, 7]);
  });
});
