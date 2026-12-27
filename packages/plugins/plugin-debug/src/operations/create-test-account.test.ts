//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import { createServer } from 'node:http';
import { describe, test } from 'vitest';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Operation from '@dxos/compute/Operation';
import { Config } from '@dxos/config';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as Harness from '@dxos/plugin-testing/Harness';

import * as DebugPlugin from '#meta';
import { DebugOperation } from '#types';

await Harness.preload({ plugins: [DebugPlugin.make(), ClientPlugin.make({})] });

type HubAccount = { identityDid: string; email: string };

/** The part of hub-service the operation calls, over HTTP: one account at most, made by redeeming a test address. */
const serveHub = async (account?: HubAccount) => {
  const redeemed: HubAccount[] = [];
  const server = createServer(async (request, response) => {
    const reply = (status: number, body: unknown) =>
      response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    const chunks: Buffer[] = [];
    for await (const chunk of request) {
      chunks.push(chunk);
    }
    switch (request.url) {
      case '/hub/account/me':
        return account
          ? reply(200, {
              success: true,
              data: {
                ...account,
                emailVerified: true,
                createdAt: new Date(0).toISOString(),
                invitationsRemaining: 0,
              },
            })
          : reply(404, { success: false, message: 'No account.', data: { type: 'no_account' } });
      case '/hub/account/invitation-code/redeem': {
        const { identityDid, email }: HubAccount = JSON.parse(Buffer.concat(chunks).toString());
        account = { identityDid, email };
        redeemed.push(account);
        return reply(200, { success: true, data: { accountId: 'account-1', emailVerificationSent: false } });
      }
      default:
        return reply(404, { success: false, message: 'Not found.' });
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  invariant(address && typeof address === 'object');
  return {
    config: new Config({ version: 1, runtime: { services: { edge: { url: `http://127.0.0.1:${address.port}` } } } }),
    redeemed,
    [Symbol.asyncDispose]: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
};

const createApp = (config?: Config) =>
  Harness.createComposerTestApp({ plugins: [ClientPlugin.make({ config }), DebugPlugin.make()] });

describe('DebugOperation.CreateTestAccount', () => {
  test('creates an account once, and tells the app about it', async ({ expect }) => {
    await using hub = await serveHub();
    await using harness = await createApp(hub.config);
    const client = harness.get(ClientCapabilities.Client);
    await EffectEx.runAndForwardErrors(initializeIdentity(client));
    const did = client.halo.identity.get()?.did;
    const cachedAccount = () =>
      harness.get(Capabilities.AtomRegistry).get(harness.get(ClientCapabilities.AccountCache)).account;
    expect(cachedAccount()).toBeUndefined();

    const first = await harness.runPromise(Operation.invoke(DebugOperation.CreateTestAccount, {}));
    expect(first.created).toBe(true);
    expect(first.email).toMatch(/^test\+.+@dxos\.org$/);
    expect(hub.redeemed).toEqual([{ identityDid: did, email: first.email }]);
    expect(cachedAccount()).toMatchObject({ identityDid: did, email: first.email });

    const second = await harness.runPromise(Operation.invoke(DebugOperation.CreateTestAccount, {}));
    expect(second).toEqual({ email: first.email, created: false });
    expect(hub.redeemed).toHaveLength(1);
  });

  test('leaves the account an identity already has', async ({ expect }) => {
    await using hub = await serveHub({ identityDid: 'did:key:someone', email: 'someone@example.com' });
    await using harness = await createApp(hub.config);
    await EffectEx.runAndForwardErrors(initializeIdentity(harness.get(ClientCapabilities.Client)));

    const result = await harness.runPromise(
      Operation.invoke(DebugOperation.CreateTestAccount, { email: 'test+other@dxos.org' }),
    );
    expect(result).toEqual({ email: 'someone@example.com', created: false });
    expect(hub.redeemed).toEqual([]);
  });

  test('refuses an address outside the test alias', async ({ expect }) => {
    await using hub = await serveHub();
    await using harness = await createApp(hub.config);
    await EffectEx.runAndForwardErrors(initializeIdentity(harness.get(ClientCapabilities.Client)));

    const exit = await harness.runPromise(
      Operation.invoke(DebugOperation.CreateTestAccount, { email: 'someone@example.com' }).pipe(Effect.exit),
    );
    expect(Exit.isFailure(exit)).toBe(true);
    expect(hub.redeemed).toEqual([]);
  });
});
