//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import * as Service from '@dxos/compute/Service';
import { Registry } from '@dxos/echo';
import { makeRegistry } from '@dxos/echo-client';

import * as HostContext from './HostContext.ts';

/**
 * The client graph's registry, so the registry reached through `Hypergraph.Service` and `Registry.Service` is one
 * object even with no space; a standalone registry when the host has no client.
 */
export const registry = Service.provide(Registry.Service, {
  lifecycle: 'application',
  make: () =>
    Layer.unwrap(
      Effect.serviceOption(HostContext.EchoSession).pipe(
        Effect.map((session) =>
          Layer.succeed(
            Registry.Service,
            Option.match(session, { onNone: () => makeRegistry(), onSome: ({ client }) => client.graph.registry }),
          ),
        ),
      ),
    ),
});
