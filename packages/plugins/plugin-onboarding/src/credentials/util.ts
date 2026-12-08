//
// Copyright 2024 DXOS.org
//

import { type Identity } from '@dxos/client/halo';
import { Context } from '@dxos/context';
import { type HubHttpClient } from '@dxos/edge-client';
import { requirePublicKey } from '@dxos/protocols/buf';

/** Slash-terminated: a relative path would otherwise replace hub's `/hub` prefix. */
const hubBase = (hubUrl: string): string => `${hubUrl.replace(/\/+$/, '')}/`;

/**
 * POST `/account/request-access` on hub-service. Adds an email to the waitlist
 * and (if configured server-side) pings Discord + Kit. Always reports success
 * back to the client to avoid leaking whether the email was already on the list.
 */
export const joinWaitlist = async ({
  hubUrl,
  email,
  identityDid,
  message,
}: {
  hubUrl: string;
  email: string;
  identityDid?: string;
  message?: string;
}): Promise<void> => {
  await fetch(new URL('account/request-access', hubBase(hubUrl)), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, identityDid, message }),
  });
};

/** Rides out a transient failure; a rate-limited answer (`{}`) is a reply, not an error, so it is not retried. */
const BIND_RETRY = { count: 2, timeout: 1_000, jitter: 500 };

/**
 * Binds `identity` to the test account for `email` through `POST /account/login` (the dev-only test-email
 * escape hatch, which replaces any earlier binding of that email). Resolves true only when the hub admits the
 * identity: a rate-limited request answers `{}` and binds nothing.
 */
export const bindTestAccount = async ({
  hub,
  email,
  identity,
}: {
  hub: HubHttpClient;
  email: string;
  identity: Identity;
}): Promise<boolean> => {
  const response = await hub.login(
    new Context(),
    { email, identityDid: identity.did, identityKey: requirePublicKey(identity.identityKey).toHex() },
    { retry: BIND_RETRY },
  );
  return response?.admitted === true;
};
