//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import { SpaceId } from '@dxos/keys';

import { REFRESH_INTERVAL_MS } from '../operations/refresh.ts';
import { type ClaimStorage, type RefreshCounts, claimPoll, releasePoll, withPollClaim } from './poll-claim.ts';

const makeStorage = (): ClaimStorage => {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
};

describe('claimPoll', () => {
  const space = SpaceId.random();
  const now = Date.parse('2026-10-02T10:00:00Z');

  test('one tab refreshes a space per interval', ({ expect }) => {
    const storage = makeStorage();
    expect(claimPoll(storage, space, now)).toBe(true);
    expect(claimPoll(storage, space, now + 60_000)).toBe(false);
    expect(claimPoll(storage, SpaceId.random(), now + 60_000)).toBe(true);
    expect(claimPoll(storage, space, now + REFRESH_INTERVAL_MS)).toBe(true);
  });

  test('a failed refresh, or a clock set back, does not hold the space', ({ expect }) => {
    const storage = makeStorage();
    claimPoll(storage, space, now);
    releasePoll(storage, space, now);
    expect(claimPoll(storage, space, now + 1)).toBe(true);
    expect(claimPoll(storage, space, now - 60_000)).toBe(true);
  });

  test('a refresh that outlasts its claim leaves the one another tab took', async ({ expect }) => {
    const storage = makeStorage();
    const later = now + REFRESH_INTERVAL_MS;
    const refresh = Effect.suspend(() => {
      claimPoll(storage, space, later);
      return Effect.fail('offline');
    });
    await Effect.runPromiseExit(withPollClaim(storage, space, now, refresh));
    expect(claimPoll(storage, space, later + 1)).toBe(false);
  });

  test('a refresh that reached nothing gives its claim back, and one that reached something keeps it', async ({
    expect,
  }) => {
    const isFree = async (refresh: Effect.Effect<RefreshCounts, string>) => {
      const storage = makeStorage();
      await Effect.runPromiseExit(withPollClaim(storage, space, now, refresh));
      return claimPoll(storage, space, now + 1);
    };
    expect(await isFree(Effect.fail('offline'))).toBe(true);
    expect(await isFree(Effect.die(new Error('defect')))).toBe(true);
    expect(await isFree(Effect.succeed({ checked: 2, failed: 2 }))).toBe(true);
    expect(await isFree(Effect.succeed({ checked: 2, failed: 1 }))).toBe(false);
    expect(await isFree(Effect.succeed({ checked: 0, failed: 0 }))).toBe(false);
  });
});
