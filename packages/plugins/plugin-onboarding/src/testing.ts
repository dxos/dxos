//
// Copyright 2026 DXOS.org
//

import { onTestFinished, vi } from 'vitest';

import { type PendingSpaceInvitationStorage } from './pending-space-invitation.ts';

export const createMemoryStorage = (): PendingSpaceInvitationStorage => {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    key: (index) => [...items.keys()][index] ?? null,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
};

/** `storage` with no room left to write. */
export const makeFullStorage = (
  storage: PendingSpaceInvitationStorage = createMemoryStorage(),
): PendingSpaceInvitationStorage => ({
  get length() {
    return storage.length;
  },
  key: storage.key,
  getItem: storage.getItem,
  setItem: () => {
    throw new Error('QuotaExceededError');
  },
  removeItem: storage.removeItem,
});

/** Web Locks that hold each request until `grant` runs the one at `index`, by default the oldest. */
export const stubHeldLocks = () => {
  const requests: (() => void)[] = [];
  vi.stubGlobal('navigator', {
    locks: {
      request: (_name: string, callback: () => unknown) =>
        new Promise((resolve) => requests.push(() => resolve(callback()))),
    },
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  return {
    get waiting() {
      return requests.length;
    },
    grant: (index = 0) => requests.splice(index, 1)[0]?.(),
  };
};
