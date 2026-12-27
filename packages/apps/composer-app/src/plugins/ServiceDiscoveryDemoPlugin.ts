//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import { DXN } from '@dxos/keys';

const KEY = 'org.dxos.plugin.serviceDiscoveryDemo';

export const meta = Plugin.makeMeta({
  key: DXN.make(KEY),
  name: 'Service discovery demo (mock services)',
  description:
    'Mock Apify, APIs.guru and MCP registries and a mock video model, listed with prices, for the scripted service-discovery demo. Nothing they answer calls a network or bills an account.',
  icon: { key: 'ph--flask--regular', hue: 'amber' },
});

/**
 * Lives in the app, and is added only with `?model=scripted:service-discovery`, so the mock services can never reach a
 * real user's broker; each module imports its data on activation, which keeps it out of the boot graph.
 */
export const make = () =>
  Plugin.define(meta).pipe(
    Plugin.addModule({
      id: `${KEY}.module.registries`,
      // Startup, as the real registries are, so a search during boot finds them.
      activatesOn: ActivationEvents.Startup,
      provides: [Capabilities.ServiceRegistry],
      activate: () =>
        Effect.promise(() => import('../demo/service-discovery/registries.ts')).pipe(
          Effect.map(({ registries }) => Capability.contributeAll(Capabilities.ServiceRegistry, registries())),
        ),
    }),
    Plugin.addModule({
      id: `${KEY}.module.video`,
      activatesOn: ActivationEvents.Startup,
      provides: [Capabilities.ServiceProvider],
      activate: () =>
        Effect.promise(() => import('../demo/service-discovery/video.ts')).pipe(
          Effect.map(({ provider }) => Capability.contribute(Capabilities.ServiceProvider, provider())),
        ),
    }),
    Plugin.make,
  )();
