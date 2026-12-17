//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { measureJoiner } from './plan.ts';

const never = <T>(): Promise<T> => new Promise<T>(() => {});

describe('measureJoiner', () => {
  test('a joiner admitted but never ready fails its own row within the budget', async ({ expect }) => {
    const measurement = await measureJoiner({
      joiner: 4,
      objects: 100,
      budgetMs: 200,
      isFatal: () => false,
      attempt: async (progress) => {
        progress.admittedMs = 1_500;
        return never();
      },
    });
    expect(measurement).toMatchObject({
      joiner: 4,
      ok: false,
      admittedMs: 1_500,
      syncedMs: undefined,
      error: 'admitted, but the space was not held within 200ms',
    });
  });

  test('a joiner stuck inside the join is cut off at the budget', async ({ expect }) => {
    const measurement = await measureJoiner({
      joiner: 0,
      objects: 100,
      budgetMs: 100,
      isFatal: () => false,
      attempt: () => never(),
    });
    expect(measurement).toMatchObject({ ok: false, admittedMs: 0, error: 'join did not complete within 100ms' });
  });

  test('a synced joiner reports the split timings', async ({ expect }) => {
    const measurement = await measureJoiner({
      joiner: 1,
      objects: 100,
      budgetMs: 1_000,
      isFatal: () => false,
      attempt: async (progress) => {
        progress.admittedMs = 2_000;
        return { spaceReadyMs: 500, settled: { ok: true, elapsedMs: 1_500 } };
      },
    });
    expect(measurement).toMatchObject({ ok: true, admittedMs: 2_000, replicationMs: 2_000, syncedMs: 4_000 });
    expect(measurement.msPerObject).toBe(20);
  });

  test('a fatal error is rethrown rather than recorded', async ({ expect }) => {
    const fatal = new Error('no agent');
    await expect(
      measureJoiner({
        joiner: 0,
        objects: 1,
        budgetMs: 1_000,
        isFatal: (err) => err === fatal,
        attempt: () => Promise.reject(fatal),
      }),
    ).rejects.toBe(fatal);
  });
});
