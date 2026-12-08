//
// Copyright 2026 DXOS.org
//

import { describe, onTestFinished, test, vi } from 'vitest';

import {
  PENDING_ACCOUNT_BIND_KEY,
  PendingAccountBind,
  type PendingAccountBindStorage,
} from './pending-account-bind.ts';

describe('PendingAccountBind', () => {
  test('a held email stays held until it is cleared', ({ expect }) => {
    const storage = createMemoryStorage();
    new PendingAccountBind(storage).stash('test+a@dxos.org');

    expect(new PendingAccountBind(storage).peek()).toBe('test+a@dxos.org');
    expect(new PendingAccountBind(storage).peek()).toBe('test+a@dxos.org');
    new PendingAccountBind(storage).clear();
    expect(new PendingAccountBind(storage).peek()).toBeUndefined();
  });

  test('an email held past a day is dropped', ({ expect }) => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const storage = createMemoryStorage();
    const pending = new PendingAccountBind(storage);
    pending.stash('test+a@dxos.org');
    vi.advanceTimersByTime(24 * 60 * 60 * 1000);

    expect(pending.peek()).toBeUndefined();
    expect(storage.getItem(PENDING_ACCOUNT_BIND_KEY)).toBeNull();
  });

  test('an entry that is not a held email is ignored', ({ expect }) => {
    const storage = createMemoryStorage();
    storage.setItem(PENDING_ACCOUNT_BIND_KEY, JSON.stringify({ email: 123, storedAt: Date.now() }));

    expect(new PendingAccountBind(storage).peek()).toBeUndefined();
  });

  test('storage that throws holds nothing', ({ expect }) => {
    const pending = new PendingAccountBind({
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    });
    pending.stash('test+a@dxos.org');

    expect(pending.peek()).toBeUndefined();
    pending.clear();
  });
});

const createMemoryStorage = (): PendingAccountBindStorage => {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
};
