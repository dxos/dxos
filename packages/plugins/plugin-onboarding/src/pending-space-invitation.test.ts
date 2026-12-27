//
// Copyright 2026 DXOS.org
//

import { describe, onTestFinished, test, vi } from 'vitest';

import { PENDING_SPACE_INVITATION_KEY, PendingSpaceInvitation } from './pending-space-invitation.ts';
import { createMemoryStorage, makeFullStorage, stubHeldLocks } from './testing.ts';

const ACCOUNT = { code: 'XK4F9P2A', email: 'guest@example.com' };
const OTHER_ACCOUNT = { code: 'ZZ4F9P2A', email: 'guest@example.com' };

describe('PendingSpaceInvitation', () => {
  test('a held invitation is claimed once, whichever holder takes it', async ({ expect }) => {
    const storage = createMemoryStorage();
    new PendingSpaceInvitation(storage).stash('space-code');

    expect(await new PendingSpaceInvitation(storage).take()).toBe('space-code');
    expect(await new PendingSpaceInvitation(storage).take()).toBeUndefined();
  });

  test('an invitation that waits for an account is claimed only once that is settled', async ({ expect }) => {
    const pending = new PendingSpaceInvitation(createMemoryStorage());
    pending.stash('space-code', ACCOUNT);
    expect(await pending.take()).toBeUndefined();

    await pending.settleAccount();
    expect(await pending.take()).toBe('space-code');
  });

  test('links that wait for an account are each held, and settled apart', async ({ expect }) => {
    const pending = new PendingSpaceInvitation(createMemoryStorage());
    pending.stash('space-code', ACCOUNT);
    pending.stash('other-space', OTHER_ACCOUNT);
    expect(pending.account).toEqual(OTHER_ACCOUNT);

    await pending.settleAccount({ accountCode: ACCOUNT.code });
    expect(await pending.take()).toBe('space-code');
    expect(await pending.take()).toBeUndefined();
    expect(pending.account).toEqual(OTHER_ACCOUNT);
  });

  test('a version of the app that knows nothing of accounts cannot see a link that waits for one', ({ expect }) => {
    const storage = createMemoryStorage();
    new PendingSpaceInvitation(storage).stash('space-code', ACCOUNT);
    expect(storage.getItem(PENDING_SPACE_INVITATION_KEY)).toBeNull();
  });

  test('settling a link does not bring back one another tab has claimed', async ({ expect }) => {
    const locks = stubHeldLocks();
    const storage = createMemoryStorage();
    const pending = new PendingSpaceInvitation(storage);
    pending.stash('space-code', ACCOUNT);

    const settled = [pending.settleAccount(), new PendingSpaceInvitation(storage).settleAccount()];
    locks.grant();
    await settled[0];
    const claimed = pending.take();
    locks.grant(1);
    expect(await claimed).toBe('space-code');

    locks.grant();
    await settled[1];
    const again = pending.take();
    locks.grant();
    expect(await again).toBeUndefined();
  });

  test('an invitation that storage does not accept is held until the page closes', async ({ expect }) => {
    const pending = new PendingSpaceInvitation(makeFullStorage());
    expect(pending.stash('space-code', ACCOUNT)).toBe(false);
    expect(pending.account).toEqual(ACCOUNT);

    await pending.settleAccount();
    expect(await pending.take()).toBe('space-code');
    expect(await pending.take()).toBeUndefined();
  });

  test('an invitation that storage does not accept leaves what another tab stored', async ({ expect }) => {
    const storage = createMemoryStorage();
    const full = new PendingSpaceInvitation(makeFullStorage(storage));
    full.stash('space-code');
    new PendingSpaceInvitation(storage).stash('other-space');

    expect(await full.take()).toBe('space-code');
    expect(await new PendingSpaceInvitation(storage).take()).toBe('other-space');
  });

  test('an invitation held past a day is dropped', async ({ expect }) => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const pending = new PendingSpaceInvitation(createMemoryStorage());
    pending.stash('space-code');
    vi.advanceTimersByTime(24 * 60 * 60 * 1000);

    expect(await pending.take()).toBeUndefined();
  });

  test('an entry that is not a held invitation is ignored', async ({ expect }) => {
    const storage = createMemoryStorage();
    storage.setItem(PENDING_SPACE_INVITATION_KEY, JSON.stringify({ code: 123, storedAt: Date.now() }));

    expect(await new PendingSpaceInvitation(storage).take()).toBeUndefined();
  });

  test('a holder that is no longer eligible once the lock is granted leaves the invitation held', async ({
    expect,
  }) => {
    const storage = createMemoryStorage();
    new PendingSpaceInvitation(storage).stash('space-code');

    const locks = stubHeldLocks();
    let eligible = true;
    const claim = new PendingSpaceInvitation(storage).take(() => eligible);
    eligible = false;
    locks.grant();

    expect(await claim).toBeUndefined();
    vi.unstubAllGlobals();
    expect(await new PendingSpaceInvitation(storage).take()).toBe('space-code');
  });

  test('a lock that cannot be taken claims nothing', async ({ expect }) => {
    vi.stubGlobal('navigator', { locks: { request: () => Promise.reject(new Error('SecurityError')) } });
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const pending = new PendingSpaceInvitation(createMemoryStorage());
    pending.stash('space-code');

    await expect(pending.take()).resolves.toBeUndefined();
  });
});
