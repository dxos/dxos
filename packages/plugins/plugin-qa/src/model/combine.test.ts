//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type Cell } from '@dxos/qa';

import { combinationOf, withStageMetrics } from './combine.ts';

const cell = (metrics: Record<string, number>): Cell => ({ status: 'passed', durationMs: 1, metrics });

describe('combinationOf', () => {
  test('a cost adds up', ({ expect }) => {
    const names = ['wall', 'cpu', 'reactRenders', 'reactWastedRenders', 'layoutCount', 'sqliteInserts'];
    expect(names.map((name) => combinationOf(name, {}))).toEqual(names.map(() => 'sum'));
    expect(combinationOf('automergeSaveBytes', { unit: 'bytes' })).toBe('sum');
    expect(combinationOf('SQLite read bytes', { unit: 'bytes' })).toBe('sum');
  });

  test('a level is its worst', ({ expect }) => {
    const names = ['heapBytes', 'peak app footprint', 'worst tab lag p95', 'submit to request p50', 'lagP95MsTab'];
    expect(names.map((name) => combinationOf(name, {}))).toEqual(names.map(() => 'max'));
  });

  test('a rate or a ratio is averaged', ({ expect }) => {
    expect(combinationOf('throughput', { unit: 'ops/s' })).toBe('mean');
    expect(combinationOf('hits', { unit: 'ratio' })).toBe('mean');
    expect(combinationOf('perCall', { unit: 'µs' })).toBe('mean');
    expect(combinationOf('msPerFrame', { unit: 'ms' })).toBe('mean');
  });
});

describe('withStageMetrics', () => {
  test('combines what the stages measured, and leaves out those that did not run', ({ expect }) => {
    const stages = [
      cell({ cpu: 10, heapBytes: 5, cacheRatio: 1 }),
      null,
      cell({ cpu: 20, heapBytes: 3, cacheRatio: 0 }),
    ];
    const metrics = { cacheRatio: { unit: 'ratio' } } as const;
    expect(withStageMetrics(cell({}), stages, metrics).metrics).toEqual({ cpu: 30, heapBytes: 5, cacheRatio: 0.5 });
  });

  test('what the test measured itself wins', ({ expect }) => {
    expect(withStageMetrics(cell({ cpu: 7 }), [cell({ cpu: 1 }), cell({ cpu: 2 })], {}).metrics).toEqual({ cpu: 7 });
  });
});
