//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, onTestFinished, test, vi } from 'vitest';

import { Config } from '@dxos/client';
import { DEFAULT_HUB_URL } from '@dxos/client-protocol';
import * as EffectEx from '@dxos/effect/EffectEx';
import { PublicKey } from '@dxos/keys';
import { buf, fromPublicKey } from '@dxos/protocols/buf';
import { IdentitySchema } from '@dxos/protocols/buf/dxos/client/services_pb';

import * as Account from './Account.ts';

describe('getHubUrl', () => {
  test('prefers the bundler-set app env over the services key', ({ expect }) => {
    const config = new Config({
      runtime: { app: { env: { DX_HUB_URL: 'https://hub.env/' } }, services: { hub: { url: 'https://hub.svc/' } } },
    });
    expect(Account.getHubUrl({ config })).toBe('https://hub.env/');
  });

  test('falls back to the services key, then to the default', ({ expect }) => {
    expect(
      Account.getHubUrl({ config: new Config({ runtime: { services: { hub: { url: 'https://hub.svc/' } } } }) }),
    ).toBe('https://hub.svc/');
    // The case the CLI hits: no bundler ever wrote `runtime.app.env`.
    expect(Account.getHubUrl({ config: new Config() })).toBe(DEFAULT_HUB_URL);
  });
});

describe('access codes', () => {
  test('accepts hyphenated, bare, and lower-case forms', ({ expect }) => {
    expect(Account.isValidAccessCodeFormat('ABCD2345')).toBe(true);
    expect(Account.isValidAccessCodeFormat('ABCD-2345')).toBe(true);
    expect(Account.isValidAccessCodeFormat('abcd-2345')).toBe(true);
    expect(Account.isValidAccessCodeFormat('  ABCD-2345  ')).toBe(true);
  });

  test('forgives hyphen placement — normalization strips them all', ({ expect }) => {
    expect(Account.isValidAccessCodeFormat('ABC-D2345')).toBe(true);
    expect(Account.isValidAccessCodeFormat('AB-CD-23-45')).toBe(true);
  });

  test('accepts vanity codes, with or without their hyphens', ({ expect }) => {
    expect(Account.isValidAccessCodeFormat('SF-MEETUP-7K2Q')).toBe(true);
    expect(Account.isValidAccessCodeFormat('sfmeetup7k2q')).toBe(true);
    // A vanity prefix may use any letter, so a code that reads as ambiguous Crockford is still well-formed.
    expect(Account.isValidAccessCodeFormat('ABCI-2345')).toBe(true);
  });

  test('rejects wrong lengths and stray characters', ({ expect }) => {
    expect(Account.isValidAccessCodeFormat('ABCD234')).toBe(false);
    expect(Account.isValidAccessCodeFormat('A-VERY-LONG-MEETUP-NAME-FOR-SF-7K2Q')).toBe(false);
    expect(Account.isValidAccessCodeFormat('SF MEETUP 7K2Q')).toBe(false);
    expect(Account.isValidAccessCodeFormat('')).toBe(false);
  });

  test('normalizes to the canonical form hub-service matches', ({ expect }) => {
    expect(Account.normalizeAccessCode(' abcd-2345 ')).toBe('ABCD2345');
    expect(Account.normalizeAccessCode('ABCD2345')).toBe('ABCD2345');
  });
});

describe('accountErrorType', () => {
  test('reads the hub discriminator from the cause chain', ({ expect }) => {
    const hubFailure = Object.assign(new Error('redemption failed'), {
      data: { type: 'email_already_registered' },
    });
    expect(Account.accountErrorType(hubFailure)).toBe('email_already_registered');
    expect(Account.accountErrorType(new Account.AccountRedemptionError({ cause: hubFailure }))).toBe(
      'email_already_registered',
    );
    expect(Account.accountErrorType(new Error('plain'))).toBeUndefined();
  });

  test('ignores unknown discriminators and terminates on cyclic causes', ({ expect }) => {
    const unknown = Object.assign(new Error('other'), { data: { type: 'not_an_account_error' } });
    expect(Account.accountErrorType(unknown)).toBeUndefined();

    const cyclic = new Error('a');
    cyclic.cause = cyclic;
    expect(Account.accountErrorType(cyclic)).toBeUndefined();
  });
});

describe('createInvitationLink', () => {
  const LINK = 'https://composer.space/?spaceInvitationCode=space';
  const EMAIL = 'guest+1@example.com';

  /** Records the order of the calls that cost something, and whether the link was taken back. */
  const setup = ({ exists = false, invitationsRemaining = 1 } = {}) => {
    const calls: string[] = [];
    const hub = Account.createHubClient('https://hub.test/');
    hub.getAccount = async () => makeAccount(invitationsRemaining);
    hub.checkEmailExists = async () => ({ exists });
    hub.issueAccountInvitation = async () => {
      calls.push('issue');
      return { code: 'ABCD2345' };
    };
    const createLink = Effect.sync(() => {
      calls.push('link');
      return { link: LINK, cancel: async () => void calls.push('cancel') };
    });
    const create = () => EffectEx.runAndForwardErrors(Account.createInvitationLink({ hub, email: EMAIL, createLink }));
    return { hub, calls, create };
  };

  test('lets someone without an account sign up from the link', async ({ expect }) => {
    const { calls, create } = setup();
    const url = new URL((await create()).link);
    expect(url.searchParams.get('spaceInvitationCode')).toBe('space');
    expect(Account.readAccountInvitation(url)).toEqual({ code: 'ABCD2345', email: EMAIL });
    // An issued invitation cannot be taken back if the link then fails.
    expect(calls).toEqual(['link', 'issue']);
  });

  test('spends no invitation on someone who has an account', async ({ expect }) => {
    const { calls, create } = setup({ exists: true });
    expect(await create()).toEqual({ link: LINK });
    expect(calls).toEqual(['link']);
  });

  test('makes no link when the address cannot be checked or no invitation is left', async ({ expect }) => {
    const unchecked = setup();
    unchecked.hub.checkEmailExists = () => Promise.reject(new Error('offline'));
    await expect(unchecked.create()).rejects.toThrow(Account.EmailProbeUnavailableError);
    expect(unchecked.calls).toEqual([]);

    const spent = setup({ invitationsRemaining: 0 });
    const error = await spent.create().catch((error: unknown) => error);
    expect(Account.accountErrorType(error)).toBe('no_invitations_remaining');
    expect(spent.calls).toEqual([]);
  });

  test.for([
    { call: 'getAccount', calls: [] },
    { call: 'issueAccountInvitation', calls: ['link', 'cancel'] },
  ] as const)('fails when Hub never answers $call, and leaves no link behind', async ({ call, calls }, { expect }) => {
    useFakeTimers();
    const { hub, create, ...made } = setup();
    hub[call] = () => new Promise<never>(() => {});
    const failed = vi.fn();
    void create().catch(failed);

    await vi.advanceTimersByTimeAsync(30_000);
    expect(failed).toHaveBeenCalledWith(expect.any(Account.InvitationIssueError));
    expect(made.calls).toEqual(calls);
  });

  test('says so when the unused link could not be cancelled, and still why it was not used', async ({ expect }) => {
    const { hub } = setup();
    hub.issueAccountInvitation = () =>
      Promise.reject(Object.assign(new Error('refused'), { data: { type: 'no_invitations_remaining' } }));
    const createLink = Effect.succeed({ link: LINK, cancel: () => Promise.reject(new Error('offline')) });
    const error = await EffectEx.runAndForwardErrors(
      Account.createInvitationLink({ hub, email: EMAIL, createLink }),
    ).catch((error: unknown) => error);
    expect(error).toBeInstanceOf(Account.InvitationCleanupError);
    expect(Account.accountErrorType(error)).toBe('no_invitations_remaining');
  });
});

describe('getStatus', () => {
  test.for([
    { hub: 'has the account', getAccount: async () => makeAccount(), status: 'present' },
    {
      hub: 'has no account',
      getAccount: () => Promise.reject(Object.assign(new Error('not found'), { data: { type: 'no_account' } })),
      status: 'missing',
    },
    { hub: 'fails', getAccount: () => Promise.reject(new Error('offline')), status: 'unknown' },
    { hub: 'does not answer', getAccount: () => new Promise<never>(() => {}), status: 'unknown' },
  ])('is $status when Hub $hub', async ({ getAccount, status }, { expect }) => {
    useFakeTimers();
    const hub = Account.createHubClient('https://hub.test/');
    hub.getAccount = getAccount;
    const settled = vi.fn();
    void EffectEx.runAndForwardErrors(Account.getStatus({ hub })).then(settled);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(settled).toHaveBeenCalledWith(status);
  });
});

describe('signUpWithEmail', () => {
  test.for([
    // The CLI answers a failure by telling the user to delete the identity, which could own the account by then.
    { redemptionTimeout: undefined, ended: false },
    { redemptionTimeout: '30 seconds', ended: true },
  ] as const)('a redemption with a limit of $redemptionTimeout gives up: $ended', async (options, { expect }) => {
    useFakeTimers();
    const hub = Account.createHubClient('https://hub.test/');
    hub.checkEmailExists = async () => ({ exists: false });
    hub.redeemInvitationCode = () => new Promise(() => {});
    const ensureIdentity = Effect.succeed(
      buf.create(IdentitySchema, { did: 'did:halo:me', identityKey: fromPublicKey(PublicKey.random()) }),
    );
    const succeeded = vi.fn();
    const failed = vi.fn();
    void EffectEx.runAndForwardErrors(
      Account.signUpWithEmail({
        hub,
        email: 'me@example.com',
        code: 'XK4F9P2A',
        ensureIdentity,
        redemptionTimeout: options.redemptionTimeout,
      }),
    ).then(succeeded, failed);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(succeeded).not.toHaveBeenCalled();
    expect(failed.mock.calls).toEqual(options.ended ? [[expect.any(Account.AccountRedemptionError)]] : []);
  });
});

const makeAccount = (invitationsRemaining = 0) => ({
  identityDid: 'did:halo:me',
  email: 'me@example.com',
  emailVerified: true,
  createdAt: new Date(0).toISOString(),
  invitationsRemaining,
});

const useFakeTimers = () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
};
