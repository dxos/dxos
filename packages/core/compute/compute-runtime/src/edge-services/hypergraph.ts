//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import * as Service from '@dxos/compute/Service';
import { Hypergraph } from '@dxos/echo';

import * as HostContext from './HostContext.ts';

/**
 * The cross-space handle beside the space-scoped database: an operation a harness hook invokes is handed a payload
 * with no space id, so it has to find its own space.
 */
export const hypergraph = Service.provide(Hypergraph.Service, {
  lifecycle: 'application',
  make: () =>
    Layer.unwrap(
      Effect.serviceOption(HostContext.EchoSession).pipe(
        Effect.map(
          Option.match({
            onNone: () => Hypergraph.notAvailable,
            onSome: ({ client }) => Hypergraph.layer(client.graph),
          }),
        ),
      ),
    ),
});
