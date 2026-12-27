//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Operation from '@dxos/compute/Operation';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as TestAccount from '@dxos/plugin-client/TestAccount';

import { DebugOperation } from '#types';

import { TestAccountUnavailableError } from '../errors.ts';

const handler: Operation.WithHandler<typeof DebugOperation.CreateTestAccount> = DebugOperation.CreateTestAccount.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ email }) {
      const client = yield* Capability.get(ClientCapabilities.Client);
      const hubUrl = TestAccount.getHubUrl(client.config);
      if (!hubUrl) {
        return yield* Effect.fail(new TestAccountUnavailableError({ message: 'No EDGE service is configured.' }));
      }
      if (!client.halo.identity.get()) {
        return yield* Effect.fail(new TestAccountUnavailableError({ message: 'There is no identity yet.' }));
      }

      const { account, created } = yield* TestAccount.ensure(client, { hubUrl, email });

      // What the app shows and offers follows the cache, so controls held back for want of an account open up now.
      const registry = yield* Capability.get(Capabilities.AtomRegistry);
      registry.update(yield* Capability.get(ClientCapabilities.AccountCache), (cache) => ({
        ...cache,
        account,
        fetchedAt: Date.now(),
      }));
      return { email: account.email, created };
    }),
  ),
);

export default handler;
