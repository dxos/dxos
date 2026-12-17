//
// Copyright 2026 DXOS.org
//

import { describe, onTestFinished, test, vi } from 'vitest';

import {
  PENDING_ACCOUNT_BIND_KEY,
  PendingAccountBind,
  type PendingAccountBindStorage,
} from './pending-account-bind.ts';

const HUB_URL = 'https://hub.example.com';

describe('PendingAccountBind', () => {
  test('a held bind stays held until it is cleared', ({ expect }) => {
    const storage = createMemoryStorage();
    new PendingAccountBind(storage).stash({ email: 'test+a@dxos.org', hubUrl: HUB_URL });

    expect(new PendingAccountBind(storage).peek()).toEqual({ email: 'test+a@dxos.org', hubUrl: HUB_URL });
    expect(new PendingAccountBind(storage).peek()).toEqual({ email: 'test+a@dxos.org', hubUrl: HUB_URL });
    new PendingAccountBind(storage).clear();
    expect(new PendingAccountBind(storage).peek()).toBeUndefined();
  });

  test('a held bind is assigned to the identity created for it', ({ expect }) => {
    const storage = createMemoryStorage();
    const pending = new PendingAccountBind(storage);
    pending.stash({ email: 'test+a@dxos.org', hubUrl: HUB_URL });
    pending.assign('did:halo:a');

    expect(new PendingAccountBind(storage).peek()).toEqual({
      email: 'test+a@dxos.org',
      hubUrl: HUB_URL,
      identityDid: 'did:halo:a',
    });
  });

  test('a bind held past a day is dropped', ({ expect }) => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const storage = createMemoryStorage();
    const pending = new PendingAccountBind(storage);
    pending.stash({ email: 'test+a@dxos.org', hubUrl: HUB_URL });
    vi.advanceTimersByTime(24 * 60 * 60 * 1000);

    expect(pending.peek()).toBeUndefined();
    expect(storage.getItem(PENDING_ACCOUNT_BIND_KEY)).toBeNull();
  });

  test('an entry that is not a held bind is dropped', ({ expect }) => {
    const storage = createMemoryStorage();
    storage.setItem(PENDING_ACCOUNT_BIND_KEY, JSON.stringify({ email: 'test+a@dxos.org', storedAt: Date.now() }));

    expect(new PendingAccountBind(storage).peek()).toBeUndefined();
    expect(storage.getItem(PENDING_ACCOUNT_BIND_KEY)).toBeNull();
  });

  test('an entry that is not JSON is dropped', ({ expect }) => {
    const storage = createMemoryStorage();
    storage.setItem(PENDING_ACCOUNT_BIND_KEY, '{not json');

    expect(new PendingAccountBind(storage).peek()).toBeUndefined();
    expect(storage.getItem(PENDING_ACCOUNT_BIND_KEY)).toBeNull();
  });

  test('an entry stored in the future is dropped', ({ expect }) => {
    const storage = createMemoryStorage();
    storage.setItem(
      PENDING_ACCOUNT_BIND_KEY,
      JSON.stringify({ email: 'test+a@dxos.org', hubUrl: HUB_URL, storedAt: Date.now() + 60_000 }),
    );

    expect(new PendingAccountBind(storage).peek()).toBeUndefined();
    expect(storage.getItem(PENDING_ACCOUNT_BIND_KEY)).toBeNull();
  });

  test('storage that throws holds the bind for this page only', ({ expect }) => {
    const throwing = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    const pending = new PendingAccountBind(throwing);
    pending.stash({ email: 'test+a@dxos.org', hubUrl: HUB_URL });

    expect(pending.peek()).toEqual({ email: 'test+a@dxos.org', hubUrl: HUB_URL });
    expect(new PendingAccountBind(throwing).peek()).toBeUndefined();
    pending.clear();
    expect(pending.peek()).toBeUndefined();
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
