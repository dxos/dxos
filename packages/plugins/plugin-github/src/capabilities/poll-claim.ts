//
// Copyright 2026 DXOS.org
//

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

/** Gives the interval back after a refresh that failed, so the next tick of any tab retries it. */
export const releasePoll = (storage: ClaimStorage, spaceId: SpaceId): void => storage.removeItem(claimKey(spaceId));
