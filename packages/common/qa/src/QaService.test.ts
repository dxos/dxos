//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import * as ServiceEndpoint from '@dxos/compute/ServiceEndpoint';
import * as ServiceStub from '@dxos/compute/ServiceStub';
import * as EffectEx from '@dxos/effect/EffectEx';

import * as QaService from './QaService.ts';
import { type RunReport } from './report.ts';
import { makeMemoryClient, seedDemos, seedReports } from './testing/seed.ts';

const reports = seedReports();
const memory = makeMemoryClient([...reports, ...seedDemos(reports)]);

const connect = () => {
  const pushed: RunReport[] = [];
  const endpoint = ServiceEndpoint.serve(QaService.Contract, {
    ...memory,
    pushReport: (report) =>
      Effect.sync(() => {
        pushed.push(report);
        return { id: report.id, tests: report.tests.length, duplicate: false };
      }),
  });
  const remote = ServiceStub.make(QaService.Contract, {
    url: 'https://qa.test',
    fetch: (request) => EffectEx.runPromise(endpoint(request)),
  });
  return { remote, pushed };
};

describe('QaService over HTTP', () => {
  test('reads are the same as from the implementation', async ({ expect }) => {
    const { remote } = connect();
    const matrix = await EffectEx.runPromise(remote.getMatrix({ kind: 'perf', runs: 5 }));
    expect(matrix.runs).toHaveLength(5);
    expect(matrix).toEqual(await EffectEx.runPromise(memory.getMatrix({ kind: 'perf', runs: 5 })));

    const [{ testId }] = matrix.rows;
    const [{ run }] = matrix.runs;
    expect(await EffectEx.runPromise(remote.getHistory({ testId }))).toEqual(
      await EffectEx.runPromise(memory.getHistory({ testId })),
    );
    expect(await EffectEx.runPromise(remote.getRun({ runId: run.id }))).toEqual(
      await EffectEx.runPromise(memory.getRun({ runId: run.id })),
    );
    expect((await EffectEx.runPromise(remote.listRuns({}))).runs).toHaveLength(34);
    expect(await EffectEx.runPromise(remote.listDemos({ limit: 3 }))).toEqual(
      await EffectEx.runPromise(memory.listDemos({ limit: 3 })),
    );
    const since = '2026-12-01T00:00:00.000Z';
    expect(await EffectEx.runPromise(remote.getTestTotals({ since }))).toEqual(
      await EffectEx.runPromise(memory.getTestTotals({ since })),
    );
    expect(await EffectEx.runPromise(remote.getCurrentCounts({}))).toEqual(
      await EffectEx.runPromise(memory.getCurrentCounts({})),
    );
  });

  test('what is not there is null', async ({ expect }) => {
    const { remote } = connect();
    expect(await EffectEx.runPromise(remote.getRun({ runId: 'none' }))).toBeNull();
    expect(await EffectEx.runPromise(remote.getHistory({ testId: 'none' }))).toBeNull();
  });

  test('a report arrives as it was sent', async ({ expect }) => {
    const { remote, pushed } = connect();
    const [report] = reports;
    const receipt = await EffectEx.runPromise(remote.pushReport(report));
    expect(receipt).toEqual({ id: report.id, tests: report.tests.length, duplicate: false });
    expect(pushed).toEqual([report]);
  });

  test('a limit over the maximum is not a query', ({ expect }) => {
    const decode = Schema.decodeUnknownExit(QaService.MatrixQuery);
    expect(decode({ runs: 100 })._tag).toBe('Success');
    expect(decode({ runs: 101 })._tag).toBe('Failure');
  });
});
