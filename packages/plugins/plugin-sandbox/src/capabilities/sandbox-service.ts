//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Service from '@dxos/compute/Service';

import { RepositoryService, SandboxService } from '#types';

import { layerFromCapabilities, layerRepository } from '../services/layer.ts';

/** One backend for the application: local sandboxes share proxies and per-sandbox command locks. */
const SandboxLayerSpec = Service.provide(SandboxService.Service, {
  lifecycle: 'application',
  requires: [Capability.Service],
  make: () => layerFromCapabilities,
});

const RepositoryLayerSpec = Service.provide(RepositoryService.Service, {
  lifecycle: 'application',
  requires: [Capability.Service],
  make: () => layerRepository,
});

export default Capability.makeModule(() =>
  Effect.succeed([
    Capability.contribute(Capabilities.ServiceProvider, SandboxLayerSpec),
    Capability.contribute(Capabilities.ServiceProvider, RepositoryLayerSpec),
  ]),
);
