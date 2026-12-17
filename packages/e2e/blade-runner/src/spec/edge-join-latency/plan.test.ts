//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type SpaceDigest } from '../../replicants/client-replicant.ts';
import { canonical } from '../edge-stress/index.ts';
import { measureJoin } from './plan.ts';

const DIGEST: SpaceDigest = { docs: {} };

describe('measureJoin', () => {
  test('a join that never completes fails its own row within the budget', async () => {
    const began = Date.now();
    await expect(
      measureJoin({
        joiner: 2,
        objects: 100,
        expected: canonical(DIGEST),
        budgetMs: 200,
        join: () => new Promise(() => {}),
        digest: async () => DIGEST,
      }),
    ).rejects.toThrow(/joiner 2 not admitted to a ready space within 200ms/);
    expect(Date.now() - began).toBeLessThan(2_000);
  });

  test('the catch-up gets only what the join left of the budget', async () => {
    const began = Date.now();
    const measurement = await measureJoin({
      joiner: 0,
      objects: 100,
      expected: 'never',
      budgetMs: 300,
      join: async () => {
        await new Promise((resolve) => setTimeout(resolve, 200));
        return { admittedMs: 100, spaceReadyMs: 100 };
      },
      digest: async () => DIGEST,
    });
    expect(measurement.ok).toBe(false);
    // Not 200ms of join plus a fresh 300ms of polling.
    expect(Date.now() - began).toBeLessThan(650);
  });

  test('a joiner that catches up is timed across both halves', async () => {
    const measurement = await measureJoin({
      joiner: 1,
      objects: 4,
      expected: canonical(DIGEST),
      budgetMs: 1_000,
      join: async () => ({ admittedMs: 30, spaceReadyMs: 10 }),
      digest: async () => DIGEST,
    });
    expect(measurement).toMatchObject({ joiner: 1, ok: true, admittedMs: 30, spaceReadyMs: 10 });
    expect(measurement.syncedMs).toBe(30 + (measurement.replicationMs ?? Number.NaN));
  });
});
