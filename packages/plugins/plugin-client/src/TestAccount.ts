//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as Schedule from 'effect/Schedule';

import * as Account from '@dxos/app-toolkit/Account';
import { type Client } from '@dxos/client';
import { createEdgeIdentity } from '@dxos/client/edge';
import { type Config } from '@dxos/config';
import { Context } from '@dxos/context';
import { HubHttpClient } from '@dxos/edge-client';
import { BaseError } from '@dxos/errors';
import { invariant } from '@dxos/invariant';
import { EdgeCallFailedError, type GetAccountResponse } from '@dxos/protocols';

export class TestAccountError extends BaseError.extend('TestAccountError', 'Could not create a test account.') {}

export type BindOptions = {
  /** Hub-service base URL, e.g. `https://preview.dxos.network/hub/`. */
  hubUrl: string;
  /** Defaults to an alias derived from the identity, so each identity gets its own account. */
  email?: string;
};

export type EnsureResult = {
  account: GetAccountResponse;
  /** False when the identity already had an account, which is left as it is. */
  created: boolean;
};

/**
 * The hub behind the client's EDGE, which is the one EDGE asks for the identity's account. Read from the EDGE URL rather
 * than `DX_HUB_URL`, which a local build leaves empty to turn sign-up off.
 */
export const getHubUrl = (config: Config): string | undefined => {
  const edgeUrl = config.values.runtime?.services?.edge?.url;
  return edgeUrl ? new URL('hub/', edgeUrl.replace(/\/*$/, '/')).href : undefined;
};

/**
 * Two concurrent redeems of one email race to create the account, and the loser gets a 5xx; a dropped connection has no
 * status. Anything else (the hatch is off outside dev-like and preview hubs, a 429) will not change within a retry.
 */
const isTransient = (error: TestAccountError): boolean =>
  !(error.cause instanceof EdgeCallFailedError) || error.cause.status === undefined || error.cause.status >= 500;

/**
 * Binds the client's identity to a Hub account through the `test+*@dxos.org` hatch, which hub-service honours only in
 * dev-like and preview environments; EDGE services that serve account holders only (calls-service) then admit it.
 * Returns the account id.
 *
 * The default email is unique per identity, so every identity creates its own account row, and nothing removes them.
 * That is deliberate: redeeming a shared email rebinds its account to the newest identity, which would revoke every
 * other tab's access.
 */
export const bind = Effect.fnUntraced(function* (client: Client, { hubUrl, email }: BindOptions) {
  const identity = client.halo.identity.get();
  invariant(identity, 'A test account needs an identity');
  const hub = new HubHttpClient(hubUrl);
  const response = yield* Effect.tryPromise({
    try: () =>
      hub.redeemInvitationCode(new Context(), {
        email: email ?? `test+story-${identity.did.slice(-12).toLowerCase()}@dxos.org`,
        identityDid: identity.did,
      }),
    catch: (cause) => new TestAccountError({ cause }),
  }).pipe(Effect.retry({ times: 4, schedule: Schedule.exponential('250 millis'), while: isTransient }));
  invariant('accountId' in response, 'hub-service did not bind an account');
  return response.accountId;
});

/** {@link bind}, unless the identity already has an account: binding again would take a real account off it. */
export const ensure = Effect.fnUntraced(function* (client: Client, options: BindOptions) {
  const hub = new HubHttpClient(options.hubUrl);
  hub.setIdentity(createEdgeIdentity(client));
  const getAccount = Effect.tryPromise({
    try: () => hub.getAccount(new Context()),
    catch: (cause) => new TestAccountError({ cause }),
  });

  const existing = yield* getAccount.pipe(Effect.catchIf(Account.isAccountMissing, () => Effect.succeed(undefined)));
  if (existing) {
    return { account: existing, created: false } satisfies EnsureResult;
  }

  yield* bind(client, options);
  return { account: yield* getAccount, created: true } satisfies EnsureResult;
});
