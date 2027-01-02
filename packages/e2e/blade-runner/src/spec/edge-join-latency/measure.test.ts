//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type SpaceDigest } from '../../replicants/client-replicant.ts';
import { canonical } from '../edge-stress/index.ts';
import { JoinDeadlineError, measureJoiner } from './measure.ts';

const digestOf = (count: number): SpaceDigest => ({
  docs: { 'obj-0': { tokens: [], counters: [count], content: '' } },
});

describe('measureJoiner', () => {
  test('a join that never settles fails within the budget', async ({ expect }) => {
    const began = Date.now();
    await expect(
      measureJoiner(
        { join: () => new Promise(() => {}), digest: async () => digestOf(1) },
        canonical(digestOf(1)),
        200,
      ),
    ).rejects.toBeInstanceOf(JoinDeadlineError);
    expect(Date.now() - began).toBeLessThan(2_000);
  });

  test('admission and catch-up share one budget', async ({ expect }) => {
    const outcome = await measureJoiner(
      {
        join: async () => {
          await new Promise((resolve) => setTimeout(resolve, 150));
          return { admittedMs: 100, spaceReadyMs: 50 };
        },
        digest: async () => digestOf(0),
      },
      canonical(digestOf(1)),
      300,
    );
    expect(outcome).toMatchObject({ ok: false, admittedMs: 100, spaceReadyMs: 50 });
  });

  test('a joiner that catches up reports its timings', async ({ expect }) => {
    let reads = 0;
    const outcome = await measureJoiner(
      {
        join: async () => ({ admittedMs: 10, spaceReadyMs: 5 }),
        digest: async () => digestOf(++reads >= 2 ? 1 : 0),
      },
      canonical(digestOf(1)),
      5_000,
    );
    expect(outcome).toMatchObject({ ok: true, admittedMs: 10, spaceReadyMs: 5 });
  });
});
