//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import * as Credential from '@dxos/compute/Credential';
import * as Service from '@dxos/compute/Service';

import { accessTokenResolverFromService } from '../services/index.ts';
import * as HostContext from './HostContext.ts';

/**
 * Managed tokens through the space-bound EDGE binding: a function context has no identity to sign a presentation with,
 * so it cannot use the HTTP endpoint the client does.
 */
export const accessTokenResolver = Service.provide(Credential.AccessTokenResolver, {
  lifecycle: 'application',
  make: () =>
    Layer.unwrap(
      Effect.serviceOption(HostContext.AccessTokens).pipe(
        Effect.map(
          Option.match({
            onNone: () => Credential.AccessTokenResolver.notAvailable,
            onSome: (service) => accessTokenResolverFromService(service),
          }),
        ),
      ),
    ),
});
