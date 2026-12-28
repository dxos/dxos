//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type SpaceId } from '@dxos/keys';

import { GitHubNamespace } from '../namespace.ts';
import { REFRESH_INTERVAL_MS } from '../operations/refresh.ts';

/** Slack for tabs whose timers do not tick together: a claim lapses this long before the next tick is due. */
const CLAIM_SLACK_MS = 30_000;

/** The part of `localStorage` a claim needs. */
export type ClaimStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const claimKey = (spaceId: SpaceId) => `${GitHubNamespace.key}.refresh.${spaceId}`;

/** Takes the space's refresh for this interval, or returns false when another tab of this browser has it. */
export const claimPoll = (storage: ClaimStorage, spaceId: SpaceId, now: number): boolean => {
  const claimedAt = Number(storage.getItem(claimKey(spaceId)) ?? Number.NaN);
  // One from the future was written before the clock was set back, and would otherwise block every tab.
  if (claimedAt <= now && now - claimedAt < REFRESH_INTERVAL_MS - CLAIM_SLACK_MS) {
    return false;
  }
  storage.setItem(claimKey(spaceId), String(now));
  return true;
};

/** What a refresh reports: how many pull requests it asked GitHub for, and how many got no answer. */
export type RefreshCounts = { readonly checked: number; readonly failed: number };

/**
 * Runs `refresh` if this tab gets the space's claim, and gives the claim back when the refresh reached
 * nothing: it failed, died, or got no answer for any pull request.
 */
export const withPollClaim = <A extends RefreshCounts, E, R>(
  storage: ClaimStorage,
  spaceId: SpaceId,
  now: number,
  refresh: Effect.Effect<A, E, R>,
): Effect.Effect<void, E, R> =>
  Effect.suspend(() => {
    const release = Effect.sync(() => releasePoll(storage, spaceId, now));
    return claimPoll(storage, spaceId, now)
      ? refresh.pipe(
          Effect.onError(() => release),
          Effect.flatMap(({ checked, failed }) => (checked > 0 && failed === checked ? release : Effect.void)),
        )
      : Effect.void;
  });

/**
 * Gives back the interval claimed at `claimedAt` after a refresh that failed, so the next tick of any tab
 * retries it. A claim another tab has taken since, because the refresh outlasted the interval, stays.
 */
export const releasePoll = (storage: ClaimStorage, spaceId: SpaceId, claimedAt: number): void => {
  if (storage.getItem(claimKey(spaceId)) === String(claimedAt)) {
    storage.removeItem(claimKey(spaceId));
  }
};
