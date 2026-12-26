//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import type * as QaService from './QaService.ts';
import { makeMemoryClient, seedDemos, seedReports } from './testing/seed.ts';

const reports = seedReports();
const recorded = seedDemos(reports);

const list = async (query: QaService.DemosQuery, from = [...reports, ...recorded]) =>
  (await EffectEx.runPromise(makeMemoryClient(from).listDemos(query))).demos;

describe('listDemos', () => {
  test('lists the demos alone, whole and newest first', async ({ expect }) => {
    const demos = await list({});
    expect(demos.map(({ test }) => test)).toEqual(recorded.flatMap(({ tests }) => tests));
    expect(demos.map(({ run }) => run.run)).toEqual(recorded.map(({ run }) => run));
  });

  test('the time of the last demo asks for the next page', async ({ expect }) => {
    const first = await list({ limit: 3 });
    const second = await list({ limit: 3, before: first[2].run.run.startedAt });
    expect([...first, ...second]).toEqual(await list({}));
    expect(second).toHaveLength(recorded.length - 3);
  });

  test('a page does not end inside a run, whose other demos the next page would leave out', async ({ expect }) => {
    const [newest, ...older] = recorded;
    const [test] = newest.tests;
    const bundle = { ...newest, tests: ['one', 'two', 'three'].map((title) => ({ ...test, path: ['pkg', title] })) };
    expect(await list({ limit: 2 }, [bundle, ...older])).toHaveLength(3);
  });
});
