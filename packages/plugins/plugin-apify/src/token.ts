//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Credential from '@dxos/compute/Credential';
import type * as ServiceBroker from '@dxos/compute/ServiceBroker';

import { APIFY_SOURCE } from './constants.ts';
import { type TokenSource } from './registry.ts';

/**
 * Reads the token from the `AccessToken` objects of the calling space, through the `CredentialsService` the broker
 * provides for that space, as a provider that requires the service would be given it. A call made in no space has
 * no token; a lookup that fails passes its cause on.
 */
export const spaceToken =
  (broker: () => ServiceBroker.ServiceBroker | undefined): TokenSource =>
  (context) =>
    Effect.gen(function* () {
      const resolver = broker();
      if (!context.space || !resolver) {
        return undefined;
      }
      const credentials = yield* Effect.scoped(
        resolver.resolve(Credential.CredentialsService, { space: context.space }),
      );
      const found = yield* Effect.tryPromise(() => credentials.queryCredentials({ service: APIFY_SOURCE }));
      return found.find((credential) => credential.apiKey)?.apiKey;
    });
