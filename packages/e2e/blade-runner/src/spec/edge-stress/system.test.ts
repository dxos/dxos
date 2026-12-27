//
// Copyright 2026 DXOS.org
//

import { afterEach, describe, expect, test, vi } from 'vitest';

import { joinThrough } from './system.ts';

/** A joiner whose space never becomes ready never answers. */
const realWithStuckJoiner = () => ({
  invitationCodes: ['code'],
  replicants: [{ brain: { joinSpace: () => new Promise<never>(() => {}) } }],
});

describe('joinThrough', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test('a join that never completes fails naming the joiner instead of hanging the run', async () => {
    vi.useFakeTimers();
    const join = joinThrough(realWithStuckJoiner(), 0, 0);
    const outcome = expect(join).rejects.toThrow(/joinSpace\(client 0, space 0\)/);
    await vi.advanceTimersByTimeAsync(180_000);
    await outcome;
  });
});
