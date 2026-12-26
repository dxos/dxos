//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import { Config } from '@dxos/client';
import { DEFAULT_HUB_URL } from '@dxos/client-protocol';
import * as EffectEx from '@dxos/effect/EffectEx';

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

  /** Records the order of the calls that cost something: making the link and issuing an invitation. */
  const setup = (checkEmailExists: () => Promise<{ exists: boolean }>) => {
    const calls: string[] = [];
    const hub = Account.createHubClient('https://hub.test/');
    hub.checkEmailExists = checkEmailExists;
    hub.issueAccountInvitation = async () => {
      calls.push('issue');
      return { code: 'ABCD2345' };
    };
    const create = (link: () => Promise<string> = async () => LINK) =>
      EffectEx.runAndForwardErrors(
        Account.createInvitationLink({
          hub,
          email: 'guest+1@example.com',
          createLink: Effect.tryPromise(() => {
            calls.push('link');
            return link();
          }),
        }),
      );
    return { calls, create };
  };

  test('lets someone without an account sign up from the link', async ({ expect }) => {
    const { calls, create } = setup(async () => ({ exists: false }));
    const { link, code } = await create();
    expect(code).toBe('ABCD2345');
    expect(Object.fromEntries(new URL(link).searchParams)).toEqual({
      spaceInvitationCode: 'space',
      accountInvitationCode: 'ABCD2345',
      email: 'guest+1@example.com',
    });
    expect(calls).toEqual(['link', 'issue']);
  });

  test('spends no invitation on someone who has an account', async ({ expect }) => {
    const { calls, create } = setup(async () => ({ exists: true }));
    expect(await create()).toEqual({ link: LINK });
    expect(calls).toEqual(['link']);
  });

  test('spends nothing when the address cannot be checked or the link fails', async ({ expect }) => {
    const unavailable = setup(() => Promise.reject(new Error('offline')));
    await expect(unavailable.create()).rejects.toThrow(Account.EmailProbeUnavailableError);
    expect(unavailable.calls).toEqual([]);

    const broken = setup(async () => ({ exists: false }));
    await expect(broken.create(() => Promise.reject(new Error('no link')))).rejects.toThrow();
    expect(broken.calls).toEqual(['link']);
  });
});

describe('getStatus', () => {
  const getStatus = (error?: Error) => {
    const hub = Account.createHubClient('https://hub.test/');
    hub.getAccount = async () => {
      if (error) {
        throw error;
      }
      return {
        identityDid: 'did:halo:me',
        email: 'me@example.com',
        emailVerified: true,
        createdAt: new Date(0).toISOString(),
        invitationsRemaining: 0,
      };
    };
    return EffectEx.runAndForwardErrors(Account.getStatus({ hub }));
  };

  test('tells an identity without an account from a Hub that did not answer', async ({ expect }) => {
    expect(await getStatus()).toBe('present');
    expect(await getStatus(Object.assign(new Error('not found'), { data: { type: 'no_account' } }))).toBe('missing');
    expect(await getStatus(new Error('offline'))).toBe('unknown');
  });
});
