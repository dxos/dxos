//
// Copyright 2026 DXOS.org
//

import { describe, onTestFinished, test, vi } from 'vitest';

import type * as Capabilities from '@dxos/app-framework/Capabilities';
import type * as Account from '@dxos/app-toolkit/Account';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { Trigger } from '@dxos/async';
import { Client } from '@dxos/client';
import { TestBuilder } from '@dxos/client/testing';
import type * as Operation from '@dxos/compute/Operation';
import * as ClientOperation from '@dxos/plugin-client/ClientOperation';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import { InvalidRecoveryTokenError } from '@dxos/protocols';

import { WELCOME_SCREEN } from './constants.ts';
import { OnboardingManager } from './onboarding-manager.ts';
import {
  PENDING_SPACE_INVITATION_KEY,
  PendingSpaceInvitation,
  type PendingSpaceInvitationStorage,
} from './pending-space-invitation.ts';
import { createMemoryStorage, makeFullStorage, stubHeldLocks } from './testing.ts';

/** The HALO adapter's wrapper shape: the cause travels under `context.error` rather than `cause`. */
class WrappedIdentityError extends Error {
  constructor(public readonly context: { error: unknown }) {
    super('Identity operation failed');
    this.name = 'IdentityError';
  }
}

// No hubUrl is passed, so auth is skipped — the local/dev Composer configuration.
describe('OnboardingManager', () => {
  test('device invitation opens the join flow without auto-creating an identity', async ({ expect }) => {
    const { manager, getCalls } = await createManager({ deviceInvitationCode: 'test-code' });
    await manager.initialize();

    expect(getCalls(ClientOperation.JoinIdentity)).toEqual([
      expect.objectContaining({ input: { invitationCode: 'test-code' } }),
    ]);
    expect(getCalls(ClientOperation.CreateIdentity)).toHaveLength(0);
  });

  test('a pending device invitation opens the join dialog without the welcome screen', async ({ expect }) => {
    // Both dialogs would race through the operation layer, and a welcome update landing second
    // hides the join dialog — the device-join flow then stalls with no invitation input.
    const { manager, calls } = await createManager({
      hubUrl: 'https://hub.example.com',
      deviceInvitationCode: 'test-code',
    });
    await manager.initialize();

    expect(dialogSubjects(calls)).not.toContain(WELCOME_SCREEN);
  });

  test('without a device invitation a fresh identity is created', async ({ expect }) => {
    const { manager, getCalls } = await createManager({});
    await manager.initialize();

    expect(getCalls(ClientOperation.CreateIdentity)).toHaveLength(1);
    expect(getCalls(ClientOperation.JoinIdentity)).toHaveLength(0);
  });

  test('device invitation with an existing identity opens the reset dialog and stops', async ({ expect }) => {
    const { manager, calls } = await createManager({ identity: true, deviceInvitationCode: 'test-code' });
    await manager.initialize();

    // The reset confirmation must be the only operation — no recovery/agent provisioning
    // for an identity the user may be about to abandon.
    expect(calls).toEqual([
      expect.objectContaining({
        key: String(ClientOperation.ResetStorage.meta.key),
        input: { mode: 'join-new-identity', invitationCode: 'test-code' },
      }),
    ]);
  });

  test('a logout with auth disabled brings up a fresh identity in place', async ({ expect }) => {
    const { manager, getCalls } = await createManager({ identity: true });
    await manager.onIdentityDeleted();

    expect(getCalls(ClientOperation.CreateIdentity)).toHaveLength(1);
  });

  test('a logout with auth enabled returns to the welcome screen', async ({ expect }) => {
    const { manager, calls, getCalls } = await createManager({ identity: true, hubUrl: 'https://hub.example.com' });
    await manager.onIdentityDeleted();

    expect(dialogSubjects(calls)).toContain(WELCOME_SCREEN);
    expect(getCalls(ClientOperation.CreateIdentity)).toHaveLength(0);
  });

  test('a deletion that hands over to a join or recovery flow is left to it', async ({ expect }) => {
    const { manager, calls } = await createManager({ identity: true });
    await manager.onIdentityDeleted({ target: 'deviceInvitation' });
    await manager.onIdentityDeleted({ target: 'recoverIdentity' });

    expect(calls).toEqual([]);
  });

  test('url-driven signup with an already-registered email creates no identity', async ({ expect }) => {
    const { manager, getCalls } = await createManager({
      hubUrl: 'https://hub.example.com',
      email: 'existing@example.com',
      accountInvitationCode: 'XK4F9P2A',
      emailProbe: 'exists',
    });
    await manager.initialize();

    // Redemption would reject the duplicate email, stranding this identity unbindable.
    expect(getCalls(ClientOperation.CreateIdentity)).toHaveLength(0);
    expect(getCalls(ClientOperation.CreateAgent)).toHaveLength(0);
  });

  test('url-driven signup creates no identity when the email probe is rate-limited', async ({ expect }) => {
    const { manager, getCalls } = await createManager({
      hubUrl: 'https://hub.example.com',
      email: 'unknown@example.com',
      accountInvitationCode: 'XK4F9P2A',
      emailProbe: 'unavailable',
    });
    await manager.initialize();

    // An inconclusive probe says nothing about the address, so proceeding could still
    // strand an identity that redemption refuses to bind.
    expect(getCalls(ClientOperation.CreateIdentity)).toHaveLength(0);
    expect(getCalls(ClientOperation.CreateAgent)).toHaveLength(0);
  });

  test('a space invitation opened behind the gate is redeemed once the user is through it', async ({ expect }) => {
    const { manager, client, calls, getCalls } = await createManager({
      hubUrl: 'https://hub.example.com',
      spaceInvitationCode: 'space-code',
    });
    await manager.initialize();
    expect(dialogSubjects(calls)).toEqual([WELCOME_SCREEN]);
    expect(getCalls(SpaceOperation.Join)).toHaveLength(0);

    await client.halo.createIdentity();

    await expect
      .poll(() => getCalls(SpaceOperation.Join))
      .toEqual([expect.objectContaining({ input: { invitationCode: 'space-code' } })]);
  });

  test('a tab that boots signed in redeems the invitation held behind the gate', async ({ expect }) => {
    // A magic-link or OAuth tab can create the identity before this manager exists.
    const storage = createMemoryStorage();
    new PendingSpaceInvitation(storage).stash('space-code');
    const { manager, getCalls } = await createManager({ identity: true, hubUrl: 'https://hub.example.com', storage });
    await manager.initialize();

    await expect
      .poll(() => getCalls(SpaceOperation.Join))
      .toEqual([expect.objectContaining({ input: { invitationCode: 'space-code' } })]);
  });

  test('the welcome closes when the identity appears, without waiting on the held invitation', async ({ expect }) => {
    const claim = new Trigger();
    class SlowPendingSpaceInvitation extends PendingSpaceInvitation {
      override async take() {
        await claim.wait();
        return super.take();
      }
    }
    const { manager, client, calls, getCalls } = await createManager({
      hubUrl: 'https://hub.example.com',
      spaceInvitationCode: 'space-code',
      pendingSpaceInvitation: new SlowPendingSpaceInvitation(createMemoryStorage()),
    });
    onTestFinished(() => {
      claim.wake();
    });
    await manager.initialize();
    await client.halo.createIdentity();

    await expect.poll(() => closes(calls)).toBe(1);
    expect(getCalls(SpaceOperation.Join)).toHaveLength(0);
    claim.wake();
    await expect.poll(() => getCalls(SpaceOperation.Join)).toHaveLength(1);
    expect(closes(calls)).toBe(1);
  });

  test('a hidden tab leaves the held invitation until the user comes back to it', async ({ expect }) => {
    const page = stubHiddenPage();
    const { manager, client, calls, getCalls } = await createManager({
      hubUrl: 'https://hub.example.com',
      spaceInvitationCode: 'space-code',
    });
    await manager.initialize();
    await client.halo.createIdentity();

    await expect.poll(() => closes(calls)).toBe(1);
    expect(getCalls(SpaceOperation.Join)).toHaveLength(0);
    page.show();
    await expect.poll(() => getCalls(SpaceOperation.Join)).toHaveLength(1);
  });

  test('a hidden tab that boots signed in leaves the held invitation until it is visible', async ({ expect }) => {
    const page = stubHiddenPage();
    const storage = createMemoryStorage();
    new PendingSpaceInvitation(storage).stash('space-code');
    const { manager, getCalls } = await createManager({ identity: true, hubUrl: 'https://hub.example.com', storage });
    await manager.initialize();
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(getCalls(SpaceOperation.Join)).toHaveLength(0);
    expect(storage.getItem(PENDING_SPACE_INVITATION_KEY)).not.toBeNull();
    page.show();
    await expect.poll(() => getCalls(SpaceOperation.Join)).toHaveLength(1);
  });

  test('a tab hidden again by the time the lock is granted claims once it is visible again', async ({ expect }) => {
    const page = stubHiddenPage();
    const locks = stubHeldLocks();
    const storage = createMemoryStorage();
    new PendingSpaceInvitation(storage).stash('space-code');
    const { manager, getCalls } = await createManager({ identity: true, hubUrl: 'https://hub.example.com', storage });
    await manager.initialize();

    page.show();
    await expect.poll(() => locks.waiting).toBe(1);
    page.hide();
    locks.grant();
    await expect.poll(() => locks.waiting).toBe(0);
    expect(getCalls(SpaceOperation.Join)).toHaveLength(0);
    expect(storage.getItem(PENDING_SPACE_INVITATION_KEY)).not.toBeNull();

    page.show();
    await expect.poll(() => locks.waiting).toBe(1);
    locks.grant();
    await expect.poll(() => getCalls(SpaceOperation.Join)).toHaveLength(1);
  });

  test('a tab signed out while hidden leaves the invitation held for the next sign-in', async ({ expect }) => {
    const page = stubHiddenPage();
    const storage = createMemoryStorage();
    const { manager, client, getCalls } = await createManager({
      hubUrl: 'https://hub.example.com',
      spaceInvitationCode: 'space-code',
      storage,
    });
    await manager.initialize();
    await client.halo.createIdentity();
    await client.halo.deleteIdentity();
    await expect.poll(() => client.halo.identity.get()).toBeNull();
    page.show();
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(getCalls(SpaceOperation.Join)).toHaveLength(0);
    expect(await new PendingSpaceInvitation(storage).take()).toBe('space-code');
  });

  describe('a link that carries both a space and an account invitation', () => {
    const ACCOUNT = { email: 'guest@example.com', code: 'XK4F9P2A' };
    const LINK = {
      hubUrl: 'https://hub.example.com',
      spaceInvitationCode: 'space-code',
      accountInvitationCode: ACCOUNT.code,
      email: ACCOUNT.email,
    };
    const OTHER = { spaceCode: 'other-space', accountCode: 'ZZ4F9P2A', email: ACCOUNT.email };

    test('asks for the address first, then joins once the account exists', async ({ expect }) => {
      const redeeming = new Trigger();
      const hub = stubHub({ redeem: () => redeeming.wait() });
      const { manager, client, calls, getCalls } = await createManager(LINK);
      await manager.initialize();
      expect(getCalls(LayoutOperation.UpdateDialog)).toMatchObject([
        { input: { subject: WELCOME_SCREEN, props: { invitation: ACCOUNT } } },
      ]);
      expect(getCalls(ClientOperation.CreateIdentity)).toHaveLength(0);

      const signingUp = manager.signUp({ ...ACCOUNT, email: 'mine@example.com' });
      await expect.poll(() => hub.redeemed).toEqual(['mine@example.com']);
      await manager.skipSignUp(ACCOUNT.code);
      expect(client.halo.identity.get()).not.toBeNull();
      expect(closes(calls)).toBe(0);
      expect(getCalls(SpaceOperation.Join)).toHaveLength(0);

      redeeming.wake();
      expect(await signingUp).toBeUndefined();
      expect(closes(calls)).toBe(1);
      expect(getCalls(SpaceOperation.Join)).toMatchObject([{ input: { invitationCode: 'space-code' } }]);
    });

    test('a spent invitation creates no identity', async ({ expect }) => {
      stubHub({ valid: false });
      const { manager, getCalls } = await createManager(LINK);
      await manager.initialize();

      expect(await manager.signUp(ACCOUNT)).toBe('invitation-invalid');
      expect(getCalls(ClientOperation.CreateIdentity)).toHaveLength(0);
    });

    test('a failed redemption keeps the gate shut until there is an account', async ({ expect }) => {
      stubHub({ redeem: () => Promise.reject(new Error('connection reset')) });
      let accountStatus: Account.AccountStatus = 'missing';
      const { manager, calls, getCalls } = await createManager({ ...LINK, accountStatus: () => accountStatus });
      await manager.initialize();
      expect(await manager.signUp(ACCOUNT)).toBe('signup');
      expect(closes(calls)).toBe(0);

      // Hub can have created it without its response arriving.
      accountStatus = 'present';
      expect(await manager.signUp(ACCOUNT)).toBeUndefined();
      expect(getCalls(ClientOperation.CreateIdentity)).toHaveLength(1);
      expect(getCalls(SpaceOperation.Join)).toHaveLength(1);

      await manager.openInvitation(OTHER);
      expect(getCalls(SpaceOperation.Join)).toHaveLength(2);
    });

    test.for([
      { silent: 'validate', identity: false },
      { silent: 'redeem', identity: true },
    ])('a sign-up ends if Hub never answers $silent', async ({ silent, identity }, { expect }) => {
      stubHub({ [silent]: () => new Promise(() => {}) });
      const { manager } = await createManager({ ...LINK, identity, accountStatus: 'missing' });
      await manager.initialize();

      vi.useFakeTimers();
      onTestFinished(() => {
        vi.useRealTimers();
      });
      const ended = vi.fn();
      void manager.signUp(ACCOUNT).then(ended);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(ended).toHaveBeenCalledWith('signup');
    });

    test('a sign-up that crashes ends, and can be skipped', async ({ expect }) => {
      stubHub();
      const { manager, client, getCalls } = await createManager({ ...LINK, identity: true, accountStatus: 'missing' });
      await manager.initialize();
      vi.spyOn(client.halo.identity, 'get').mockImplementationOnce(() => {
        throw new Error('crash');
      });
      expect(await manager.signUp(ACCOUNT)).toBe('signup');

      await manager.skipSignUp(ACCOUNT.code);
      expect(getCalls(SpaceOperation.Join)).toHaveLength(1);
      expect(getCalls(ClientOperation.CreateAgent)).toHaveLength(1);
    });

    test('going without an account for one link leaves another to be asked about', async ({ expect }) => {
      const storage = createMemoryStorage();
      const { manager, calls, getCalls } = await createManager({
        ...LINK,
        storage,
        identity: true,
        accountStatus: 'missing',
      });
      await manager.initialize();
      // Another tab can hold one that this welcome screen does not show.
      new PendingSpaceInvitation(storage).stash(OTHER.spaceCode, { code: OTHER.accountCode, email: OTHER.email });

      await manager.skipSignUp(ACCOUNT.code);
      expect(getCalls(LayoutOperation.UpdateDialog).at(-1)).toMatchObject({
        input: { props: { invitation: { code: OTHER.accountCode } } },
      });
      expect(getCalls(SpaceOperation.Join)).toHaveLength(0);

      await manager.skipSignUp(OTHER.accountCode);
      await expect
        .poll(() => joins(calls))
        .toEqual([{ invitationCode: 'space-code' }, { invitationCode: OTHER.spaceCode }]);
    });

    test.for([
      { accountStatus: 'present', asked: false },
      { accountStatus: 'missing', asked: true },
      { accountStatus: 'unknown', asked: true },
    ] as const)(
      'someone signed in whose account is $accountStatus is asked for one: $asked',
      async ({ accountStatus, asked }, { expect }) => {
        const { manager, calls, getCalls } = await createManager({ ...LINK, identity: true, accountStatus });
        await manager.initialize();

        expect(dialogSubjects(calls).includes(WELCOME_SCREEN)).toBe(asked);
        expect(getCalls(SpaceOperation.Join)).toHaveLength(asked ? 0 : 1);
      },
    );

    test('a login without an account is asked for one, and let in once it is reported', async ({ expect }) => {
      let accountStatus: Account.AccountStatus = 'missing';
      const { manager, client, calls, getCalls } = await createManager({ ...LINK, accountStatus: () => accountStatus });
      await manager.initialize();
      await client.halo.createIdentity();
      // Joining from another device or with a recovery code replaces the first welcome screen with its own dialog.
      await expect.poll(() => dialogSubjects(calls)).toEqual([WELCOME_SCREEN, WELCOME_SCREEN]);
      expect(getCalls(SpaceOperation.Join)).toHaveLength(0);

      accountStatus = 'present';
      await manager.recheckAccount();
      expect(closes(calls)).toBe(1);
      await expect.poll(() => getCalls(SpaceOperation.Join)).toHaveLength(1);
      // Prompted for one now, a user who has a passkey would be asked to set it up again.
      expect(getCalls(ClientOperation.CreateAgent)).toHaveLength(0);
    });

    test('a sign-up that ends in a hidden tab sets up without waiting for the user to come back', async ({
      expect,
    }) => {
      stubHub();
      const { manager, getCalls } = await createManager(LINK);
      await manager.initialize();
      stubHiddenPage();

      void manager.signUp(ACCOUNT);
      await expect.poll(() => getCalls(ClientOperation.CreateAgent)).toHaveLength(1);
      expect(getCalls(SpaceOperation.Join)).toHaveLength(0);
    });

    test('an account made with a link of its own is the one the held invitation waits for', async ({ expect }) => {
      stubHub();
      const storage = createMemoryStorage();
      new PendingSpaceInvitation(storage).stash('space-code', { code: OTHER.accountCode, email: OTHER.email });
      const { manager, getCalls } = await createManager({ ...LINK, spaceInvitationCode: undefined, storage });
      await manager.initialize();

      await expect.poll(() => getCalls(SpaceOperation.Join)).toHaveLength(1);
    });

    test('is taken out of the URL when opened, and survives a reload', async ({ expect }) => {
      const page = stubLocation(
        'https://composer.space/?a=1&spaceInvitationCode=space-code&accountInvitationCode=XK4F9P2A&email=guest%40example.com',
      );
      const storage = createMemoryStorage();
      const { manager } = await createManager({ ...LINK, storage });
      await manager.initialize();
      expect(page.href).toBe('https://composer.space/?a=1');

      const reloaded = await createManager({ hubUrl: LINK.hubUrl, storage });
      await reloaded.manager.initialize();
      expect(reloaded.getCalls(LayoutOperation.UpdateDialog)).toMatchObject([
        { input: { props: { invitation: ACCOUNT } } },
      ]);
    });

    test('stays in the URL until it is used if it cannot be stored', async ({ expect }) => {
      const href =
        'https://composer.space/?spaceInvitationCode=space-code&accountInvitationCode=XK4F9P2A&email=guest%40example.com';
      const page = stubLocation(href);
      stubHub();
      const { manager, getCalls } = await createManager({ ...LINK, storage: makeFullStorage() });
      await manager.initialize();
      expect(page.href).toBe(href);

      await manager.signUp(ACCOUNT);
      await expect.poll(() => getCalls(SpaceOperation.Join)).toHaveLength(1);
      expect(page.href).toBe('https://composer.space/');
    });

    test('another tab stays shut until the account exists, and leaves the rest to this one', async ({ expect }) => {
      const notifyTabs = stubStorageEvents();
      const redeeming = new Trigger();
      stubHub({ redeem: () => redeeming.wait() });
      const shared = { storage: createMemoryStorage(), accountStatus: 'missing' } as const;
      const link = await createManager({ ...LINK, ...shared });
      const other = await createManager({ ...shared, client: link.client, hubUrl: LINK.hubUrl });
      await link.manager.initialize();
      await other.manager.initialize();

      const signingUp = link.manager.signUp(ACCOUNT);
      await expect.poll(() => dialogSubjects(other.calls)).toEqual([WELCOME_SCREEN, WELCOME_SCREEN]);

      redeeming.wake();
      await signingUp;
      notifyTabs();
      await expect.poll(() => closes(other.calls)).toBe(1);
      for (const operation of [SpaceOperation.Join, ClientOperation.CreateAgent]) {
        expect(link.getCalls(operation)).toHaveLength(1);
        expect(other.getCalls(operation)).toHaveLength(0);
      }
    });

    test('a link opened while the app runs is asked about, and used once there is an account', async ({ expect }) => {
      let accountStatus: Account.AccountStatus = 'missing';
      const { manager, calls, getCalls } = await createManager({
        ...LINK,
        identity: true,
        accountStatus: () => accountStatus,
      });
      await manager.initialize();
      await manager.openInvitation(OTHER);
      expect(getCalls(LayoutOperation.UpdateDialog).at(-1)).toMatchObject({
        input: { props: { invitation: { code: OTHER.accountCode } } },
      });
      expect(getCalls(SpaceOperation.Join)).toHaveLength(0);

      accountStatus = 'present';
      await manager.openInvitation(OTHER);
      await expect
        .poll(() => joins(calls))
        .toEqual([{ invitationCode: 'space-code' }, { invitationCode: OTHER.spaceCode }]);
      expect(getCalls(ClientOperation.CreateAgent)).toHaveLength(1);
    });

    test('a link opened during a sign-up opens once the one signed up with is done', async ({ expect }) => {
      const redeeming = new Trigger();
      const joined = new Trigger();
      stubHub({ redeem: () => redeeming.wait() });
      const { manager, calls } = await createManager({ ...LINK, whenDialogClosed: () => joined.wait() });
      await manager.initialize();
      const signingUp = manager.signUp(ACCOUNT);
      await manager.openInvitation(OTHER);
      redeeming.wake();
      await signingUp;
      await expect.poll(() => joins(calls)).toEqual([{ invitationCode: 'space-code' }]);

      joined.wake();
      await expect
        .poll(() => joins(calls))
        .toEqual([{ invitationCode: 'space-code' }, { invitationCode: OTHER.spaceCode }]);
    });

    test('a link opened over a join dialog waits for it to close', async ({ expect }) => {
      const joined = new Trigger();
      let accountStatus: Account.AccountStatus = 'present';
      let joinOpen = false;
      const askedDuringJoin: boolean[] = [];
      const { manager, calls } = await createManager({
        ...LINK,
        identity: true,
        accountStatus: () => {
          askedDuringJoin.push(joinOpen);
          return accountStatus;
        },
        whenDialogClosed: () => joined.wait(),
      });
      await manager.initialize();
      await expect.poll(() => joins(calls)).toEqual([{ invitationCode: 'space-code' }]);

      accountStatus = 'missing';
      joinOpen = true;
      const opening = manager.openInvitation(OTHER);
      joinOpen = false;
      joined.wake();
      await opening;
      expect(askedDuringJoin).toEqual([false, false]);
      expect(dialogSubjects(calls)).toEqual([WELCOME_SCREEN]);
    });

    test('an account made for an identity that has since been replaced lets nobody in', async ({ expect }) => {
      stubHub();
      const locks = stubHeldLocks();
      const { manager, client, calls } = await createManager({ ...LINK, accountStatus: 'missing' });
      await manager.initialize();
      const signingUp = manager.signUp(ACCOUNT);
      await expect.poll(() => locks.waiting).toBe(1);
      await replaceIdentity(client);

      locks.grant();
      await signingUp;
      expect(joins(calls)).toEqual([]);
      expect(dialogSubjects(calls).at(-1)).toBe(WELCOME_SCREEN);
    });

    test('an account found for an identity that is replaced meanwhile lets nobody in', async ({ expect }) => {
      stubHub({ redeem: () => Promise.reject(new Error('connection reset')) });
      const client = await createClient();
      let replaced = false;
      const accountStatus = async () => {
        if (replaced) {
          return 'missing';
        }
        replaced = true;
        await replaceIdentity(client);
        return 'present';
      };
      const { manager, calls } = await createManager({ ...LINK, client, accountStatus });
      await manager.initialize();

      await manager.signUp(ACCOUNT);
      expect(joins(calls)).toEqual([]);
      expect(dialogSubjects(calls).at(-1)).toBe(WELCOME_SCREEN);
    });

    test('a link opened as another tab deals with the last one still waits for an account', async ({ expect }) => {
      const locks = stubHeldLocks();
      const storage = createMemoryStorage();
      const accountStatus = () => {
        storage.removeItem(`${PENDING_SPACE_INVITATION_KEY}/${LINK.spaceInvitationCode}`);
        return 'missing' as const;
      };
      const { manager } = await createManager({ ...LINK, identity: true, storage, accountStatus });
      void manager.initialize();
      await expect.poll(() => locks.waiting).toBe(1);
      const other = new PendingSpaceInvitation(storage);
      other.stash(OTHER.spaceCode, { code: OTHER.accountCode, email: OTHER.email });

      locks.grant();
      expect(other.account?.code).toBe(OTHER.accountCode);
    });

    test('a space link merged into the URL of one that was not stored waits its turn', async ({ expect }) => {
      const joined = new Trigger();
      const { manager, calls } = await createManager({
        ...LINK,
        identity: true,
        accountStatus: 'missing',
        storage: makeFullStorage(),
        whenDialogClosed: () => joined.wait(),
      });
      await manager.initialize();
      await manager.openInvitation({ spaceCode: 'plain', accountCode: ACCOUNT.code, email: ACCOUNT.email });
      expect(joins(calls)).toEqual([]);

      await manager.skipSignUp(ACCOUNT.code);
      await expect.poll(() => joins(calls)).toEqual([{ invitationCode: 'space-code' }]);
      joined.wake();
      await expect.poll(() => joins(calls)).toEqual([{ invitationCode: 'space-code' }, { invitationCode: 'plain' }]);
    });

    test('a link opened during a sign-up is asked about once that sign-up fails', async ({ expect }) => {
      stubHub({ redeem: () => Promise.reject(new Error('connection reset')) });
      const { manager, calls, getCalls } = await createManager({ ...LINK, accountStatus: 'missing' });
      await manager.initialize();

      const signingUp = manager.signUp(ACCOUNT);
      await manager.openInvitation(OTHER);
      // Shown at once, it could start a second sign-up over the first.
      expect(dialogSubjects(calls)).toEqual([WELCOME_SCREEN]);

      await signingUp;
      expect(getCalls(LayoutOperation.UpdateDialog).at(-1)).toMatchObject({
        input: { props: { invitation: { code: OTHER.accountCode } } },
      });
    });
  });

  test('a refused token reports the link as expired', async ({ expect }) => {
    const { manager, toastIds } = await createManager({
      hubUrl: 'https://hub.example.com',
      token: 'test-token',
      redeemTokenError: new WrappedIdentityError({ error: new InvalidRecoveryTokenError() }),
    });
    await manager.initialize();

    expect(toastIds()).toEqual(['login-link-expired-toast']);
  });

  test('any other redemption failure reports a failed login, not an expired link', async ({ expect }) => {
    const { manager, toastIds } = await createManager({
      hubUrl: 'https://hub.example.com',
      token: 'test-token',
      redeemTokenError: new WrappedIdentityError({ error: new Error('Halo space not initialized.') }),
    });
    await manager.initialize();

    expect(toastIds()).toEqual(['login-failed-toast']);
  });
});

const createClient = async () => {
  const builder = new TestBuilder();
  const client = new Client({ services: builder.createLocalClientServices() });
  await client.initialize();
  onTestFinished(async () => {
    await client.destroy();
    await builder.destroy();
  });
  return client;
};

const createInvoker = (
  failures: Map<string, Error> = new Map(),
  handlers: Map<string, () => Promise<unknown>> = new Map(),
) => {
  const calls: { key: string; input: unknown }[] = [];
  const invokePromise: Capabilities.OperationInvoker['invokePromise'] = async (operation, ...args) => {
    const key = String(operation.meta.key);
    calls.push({ key, input: args[0] });
    await handlers.get(key)?.();
    // `invokePromise` reports a failed operation as `{ error }` rather than by rejecting.
    return failures.has(key) ? { error: failures.get(key) } : {};
  };
  const getCalls = (operation: Operation.Definition.Any) =>
    calls.filter((call) => call.key === String(operation.meta.key));
  const toastIds = () =>
    calls
      .filter((call) => call.key === String(LayoutOperation.AddToast.meta.key))
      .map((call) => (call.input as { id: string }).id);
  return { invokePromise, getCalls, calls, toastIds };
};

/**
 * Stubs the `/account/email/exists` probe. Any other hub request throws so a test can't
 * pass off the back of a silently-failing fetch. `'unavailable'` simulates the rate-limit
 * response, which must not be read as "this email is free".
 */
const stubEmailProbe = (outcome: 'exists' | 'available' | 'unavailable') => {
  vi.stubGlobal('fetch', async (input: unknown) => {
    if (!(input instanceof URL) || input.pathname !== '/account/email/exists') {
      throw new Error(`Unexpected hub request: ${String(input)}`);
    }
    if (outcome === 'unavailable') {
      return new Response(JSON.stringify({ success: false, message: 'Too many requests' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ success: true, data: { exists: outcome === 'exists' } }), {
      headers: { 'Content-Type': 'application/json' },
    });
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
};

/** Stubs the hub routes a sign-up calls, for an address that is free. `redeem` settles the redemption. */
const stubHub = ({
  valid = true,
  validate,
  redeem,
}: { valid?: boolean; validate?: () => Promise<unknown>; redeem?: () => Promise<unknown> | undefined } = {}) => {
  const redeemed: string[] = [];
  const reply = (data: unknown) =>
    new Response(JSON.stringify({ success: true, data }), { headers: { 'Content-Type': 'application/json' } });
  vi.stubGlobal('fetch', async (input: unknown, init?: RequestInit) => {
    switch (input instanceof URL ? input.pathname : undefined) {
      case '/account/email/exists':
        return reply({ exists: false });
      case '/account/invitation-code/validate':
        await validate?.();
        return reply({ valid });
      case '/account/invitation-code/redeem': {
        redeemed.push(JSON.parse(String(init?.body)).email);
        await redeem?.();
        return reply({ accountId: 'account', emailVerificationSent: true });
      }
      default:
        throw new Error(`Unexpected hub request: ${String(input)}`);
    }
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  return { redeemed };
};

/** The subjects of every dialog the manager opened, in order. */
const dialogSubjects = (calls: readonly { key: string; input: unknown }[]) =>
  calls
    .filter((call) => call.key === String(LayoutOperation.UpdateDialog.meta.key))
    .map((call) => (call.input as { subject?: string }).subject);

/** The input of each join dialog the manager opened, in order. */
const joins = (calls: readonly { key: string; input: unknown }[]) =>
  calls.filter((call) => call.key === String(SpaceOperation.Join.meta.key)).map(({ input }) => input);

/** A hidden page; `show` brings it to the front. */
const stubHiddenPage = () => {
  const page = Object.assign(new EventTarget(), { visibilityState: 'hidden' });
  vi.stubGlobal('document', page);
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const setVisibility = (state: 'visible' | 'hidden') => {
    page.visibilityState = state;
    page.dispatchEvent(new Event('visibilitychange'));
  };
  return {
    show: () => setVisibility('visible'),
    hide: () => setVisibility('hidden'),
  };
};

/** A page at `href`, which follows `history.replaceState`. */
const stubLocation = (href: string) => {
  const location = new URL(href);
  vi.stubGlobal('window', { location });
  vi.stubGlobal('document', Object.assign(new EventTarget(), { title: '', visibilityState: 'visible' }));
  vi.stubGlobal('history', {
    replaceState: (_state: unknown, _title: string, next: string) => {
      location.href = next;
    },
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  return location;
};

/** Delivers the `storage` event a browser sends when another tab has changed the held invitation. */
const stubStorageEvents = () => {
  const target = new EventTarget();
  vi.stubGlobal('addEventListener', target.addEventListener.bind(target));
  vi.stubGlobal('removeEventListener', target.removeEventListener.bind(target));
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  return () => target.dispatchEvent(Object.assign(new Event('storage'), { key: PENDING_SPACE_INVITATION_KEY }));
};

/** How many times the manager closed the dialog. */
const closes = (calls: readonly { key: string; input: unknown }[]) =>
  calls.filter(
    (call) =>
      call.key === String(LayoutOperation.UpdateDialog.meta.key) && (call.input as { state?: boolean }).state === false,
  ).length;

const replaceIdentity = async (client: Client) => {
  await client.halo.deleteIdentity();
  await client.halo.createIdentity();
};

const createManager = async (options: {
  /** Shares another manager's client, as a second tab does. */
  client?: Client;
  identity?: boolean;
  deviceInvitationCode?: string;
  spaceInvitationCode?: string;
  hubUrl?: string;
  token?: string;
  email?: string;
  accountInvitationCode?: string;
  emailProbe?: 'exists' | 'available' | 'unavailable';
  redeemTokenError?: Error;
  storage?: PendingSpaceInvitationStorage;
  pendingSpaceInvitation?: PendingSpaceInvitation;
  accountStatus?: Account.AccountStatus | (() => Account.AccountStatus | Promise<Account.AccountStatus>);
  whenDialogClosed?: () => Promise<void>;
}) => {
  const client = options.client ?? (await createClient());
  if (options.identity) {
    await client.halo.createIdentity();
  }
  if (options.emailProbe !== undefined) {
    stubEmailProbe(options.emailProbe);
  }
  const failures = new Map<string, Error>();
  if (options.redeemTokenError !== undefined) {
    failures.set(String(ClientOperation.RedeemToken.meta.key), options.redeemTokenError);
  }
  // The logout test keeps its identity, so there the operation is only recorded.
  const createIdentity = async () => client.halo.identity.get() ?? client.halo.createIdentity();
  const { invokePromise, getCalls, calls, toastIds } = createInvoker(
    failures,
    new Map([[String(ClientOperation.CreateIdentity.meta.key), createIdentity]]),
  );
  const manager = new OnboardingManager({
    invokePromise,
    client,
    deviceInvitationCode: options.deviceInvitationCode,
    spaceInvitationCode: options.spaceInvitationCode,
    pendingSpaceInvitation:
      options.pendingSpaceInvitation ?? new PendingSpaceInvitation(options.storage ?? createMemoryStorage()),
    hubUrl: options.hubUrl,
    token: options.token,
    email: options.email,
    accountInvitationCode: options.accountInvitationCode,
    whenDialogClosed: options.whenDialogClosed,
    getAccountStatus: async () =>
      typeof options.accountStatus === 'function' ? options.accountStatus() : (options.accountStatus ?? 'unknown'),
  });
  onTestFinished(() => manager.destroy());
  return { manager, client, getCalls, calls, toastIds };
};
