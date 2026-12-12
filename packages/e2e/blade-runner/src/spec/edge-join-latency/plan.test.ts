//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type SpaceDigest } from '../../replicants/client-replicant.ts';
import { canonical } from '../edge-stress/index.ts';
import { type JoinerPeer, measureJoiner } from './plan.ts';

const DIGEST: SpaceDigest = { docs: {} };

const never = <T>(): Promise<T> => new Promise<T>(() => {});

describe('measureJoiner', () => {
  test('a join that never settles fails its row within the budget', async () => {
    const peer: JoinerPeer = { joinSpace: never, digest: never };
    const began = Date.now();
    const measurement = await measureJoiner({ joiner: 3, peer, expected: '', objects: 100, budgetMs: 200 });
    expect(Date.now() - began).toBeLessThan(2_000);
    expect(measurement.ok).toBe(false);
    expect(measurement.error).toMatch(/joinSpace did not return/);
  });

  test('a digest read that never returns fails its row within the budget', async () => {
    const peer: JoinerPeer = { joinSpace: async () => ({ admittedMs: 10, spaceReadyMs: 20 }), digest: never };
    const measurement = await measureJoiner({ joiner: 0, peer, expected: '', objects: 100, budgetMs: 200 });
    expect(measurement.ok).toBe(false);
    expect(measurement.admittedMs).toBe(10);
    expect(measurement.error).toMatch(/digest did not return/);
  });

  test('a joiner that catches up is measured', async () => {
    const peer: JoinerPeer = {
      joinSpace: async () => ({ admittedMs: 10, spaceReadyMs: 20 }),
      digest: async () => DIGEST,
    };
    const measurement = await measureJoiner({
      joiner: 0,
      peer,
      expected: canonical(DIGEST),
      objects: 100,
      budgetMs: 1_000,
    });
    expect(measurement.ok).toBe(true);
    expect(measurement.syncedMs).toBeGreaterThanOrEqual(30);
  });
});
