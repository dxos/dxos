//
// Copyright 2026 DXOS.org
//

import path from 'node:path';
import { describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import { testId } from '../identity.ts';
import { type RunReport } from '../report.ts';
import { makeMemoryClient, seedReports } from '../testing/seed.ts';
import { commandOf, failingOf, flakyOf, isGone, matches, readFailures, readResults, readTotals } from './read.ts';
import { renderFailure, renderResult } from './render.ts';

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, '../../../../..');

const reports = seedReports();
const client = makeMemoryClient(reports);
const now = Math.max(...reports.map(({ run }) => Date.parse(run.startedAt)));
const options = { days: 60, now, workspaceRoot: WORKSPACE_ROOT };

const HERE = 'packages/common/qa/src/node/read.test.ts';

describe('what an agent asks', () => {
  test('a failing test comes with the commits that can have broken it, and with its error', async ({ expect }) => {
    const failing = failingOf(await EffectEx.runPromise(readTotals(client, options)));
    expect(failing.map(({ path }) => path.at(-1))).toEqual(['sends a reply']);
    const [failure] = await EffectEx.runPromise(readFailures(client, failing, options));
    const { failedAt, suspects } = failure.beginning ?? {};
    expect(suspects?.type === 'commits' && suspects.commits).toHaveLength(4);
    expect(renderFailure(failure, 0)).toContain('one of 4 commits');

    const results = await EffectEx.runPromise(readResults(client, failedAt?.run.id ?? '', failing[0].testId));
    expect(results.map(({ status }) => status)).toEqual(['failed']);
    expect(renderResult(results[0])[0]).toBe(results[0].error?.message.split('\n')[0]);
  });

  test('a test that never passed on its branch is compared with main', async ({ expect }) => {
    const [failing] = failingOf(await EffectEx.runPromise(readTotals(client, options)));
    const failsIn = ({ tests }: RunReport) =>
      tests.some((test) => testId(test) === failing.testId && test.status === 'failed');
    const branched = makeMemoryClient(
      reports.map((report) => (failsIn(report) ? { ...report, source: { ...report.source, branch: 'work' } } : report)),
    );
    const branch = { ...options, branch: 'work' };
    const [failure] = await EffectEx.runPromise(readFailures(branched, [failing], branch));
    expect(failure.beginning?.passedAt?.source.branch).toBe('main');
    expect(failure.beginning?.suspects?.type).toBe('commits');
  });

  test('a flaky test is not a failing one', async ({ expect }) => {
    const totals = await EffectEx.runPromise(readTotals(client, options));
    const flaky = flakyOf(totals);
    expect(flaky.length).toBeGreaterThan(0);
    expect(flaky.filter((test) => failingOf(totals).includes(test))).toEqual([]);
  });

  test('a test is found by words of its name, its package and its kind', async ({ expect }) => {
    const { tests } = await EffectEx.runPromise(readTotals(client, options));
    const found = (words: string[]) => tests.filter((test) => matches(test, { words })).map(({ path }) => path.at(-1));
    expect(found(['composer-e2e', 'Sends a'])).toEqual(['sends a reply']);
    expect(found(['composer-e2e', 'nothing like it'])).toEqual([]);
    expect(tests.filter((test) => matches(test, { kind: 'perf' })).every(({ kind }) => kind === 'perf')).toBe(true);
  });
});

describe('a test in this checkout', () => {
  test('runs with the task of its kind', ({ expect }) => {
    expect(commandOf({ file: HERE, kind: 'unit' }, WORKSPACE_ROOT)).toBe('moon run qa:test -- src/node/read.test.ts');
    expect(commandOf({ file: HERE, kind: 'e2e' }, WORKSPACE_ROOT)).toBe('moon run qa:e2e -- src/node/read.test.ts');
    const scenario = 'packages/apps/composer-app/src/playwright/scenarios/perf-object-open.spec.ts';
    expect(commandOf({ file: scenario, kind: 'perf' }, WORKSPACE_ROOT)).toBe(
      'pnpm perf run -n 1 --scenario object-open',
    );
    expect(commandOf({ file: HERE, kind: 'perf' }, WORKSPACE_ROOT)).toBeUndefined();
    expect(commandOf({ kind: 'unit' }, WORKSPACE_ROOT)).toBeUndefined();
  });

  test('is gone when its file is', ({ expect }) => {
    expect(isGone({ file: HERE }, WORKSPACE_ROOT)).toBe(false);
    expect(isGone({ file: 'packages/common/qa/src/none.test.ts' }, WORKSPACE_ROOT)).toBe(true);
    expect(isGone({}, WORKSPACE_ROOT)).toBe(false);
  });
});
