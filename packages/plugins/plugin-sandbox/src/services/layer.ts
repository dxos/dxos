//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import type * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import * as MachineService from '@dxos/compute/MachineService';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';

import { getLocalSandboxBackend } from '#local-backend';

import * as RepositoryService from '../types/RepositoryService.ts';
import type * as SandboxBackend from '../types/SandboxBackend.ts';
import * as SandboxCapabilities from '../types/SandboxCapabilities.ts';
import * as Settings from '../types/Settings.ts';
import { makeEdgeBackend } from './edge-backend.ts';
import { makeEdgeRepositoryBackend } from './repository-backend.ts';
import { makeSandboxProvider } from './sandbox-provider.ts';
import { type EdgeContext } from './sandbox-url.ts';

/** Environment variable selecting the backend under Node or Bun; it overrides the plugin setting. */
export const SANDBOX_BACKEND_ENV = 'DX_SANDBOX_BACKEND';

/** Repositories live on EDGE whichever backend runs the sandboxes: they are what outlives them. */
export const layerRepository: Layer.Layer<RepositoryService.Service, never, Capability.Service> = Layer.effect(
  RepositoryService.Service,
  Effect.gen(function* () {
    return makeEdgeRepositoryBackend(edgeContext(yield* Capability.Service));
  }),
);

/** The `sandbox` provider over EDGE alone. */
export const providerEdge = (capabilities: CapabilityManager.CapabilityManager): MachineService.Provider =>
  makeSandboxProvider({
    remote: makeEdgeBackend(edgeContext(capabilities)),
    local: Effect.fail(new MachineService.MachineError({ message: 'Local sandboxes are not enabled here.' })),
    preference: () => 'remote',
  });

/**
 * The `sandbox` provider over this machine alone. Only Node and Bun can spawn processes; elsewhere every
 * call fails, rather than the provider, so a runtime that never uses a sandbox is not broken by asking for one.
 */
export const providerLocal = (): MachineService.Provider =>
  makeSandboxProvider({
    remote: unavailable('edge', 'EDGE sandboxes are not enabled here.'),
    local: localBackend(() => undefined),
    preference: () => 'local',
  });

/** EDGE unless `DX_SANDBOX_BACKEND=local`, for embedders and tests without the plugin's settings. */
export const provider = (capabilities: CapabilityManager.CapabilityManager): MachineService.Provider =>
  makeSandboxProvider({
    remote: makeEdgeBackend(edgeContext(capabilities)),
    local: localBackend(() => undefined),
    preference: () => envPreference() ?? 'remote',
  });

/**
 * The provider the plugin contributes: EDGE or local per the plugin setting (`DX_SANDBOX_BACKEND`
 * overrides it under Node or Bun), read on every call so a change applies without a restart; a caller
 * may name the location instead. Where this runtime cannot spawn processes, local sandboxes come from a
 * contributed {@link SandboxCapabilities.LocalLauncher} — the desktop app's helper process.
 */
export const providerFromCapabilities = (
  capabilities: CapabilityManager.CapabilityManager,
): MachineService.Provider => {
  const setting = (): Settings.Backend | undefined => {
    const [settings] = capabilities.getAll(SandboxCapabilities.Settings);
    const [registry] = capabilities.getAll(Capabilities.AtomRegistry);
    return settings && registry ? registry.get(settings).backend : undefined;
  };
  return makeSandboxProvider({
    remote: makeEdgeBackend(edgeContext(capabilities)),
    local: localBackend(() => capabilities.getAll(SandboxCapabilities.LocalLauncher)[0]),
    preference: () => envPreference() ?? toLocation(setting() ?? Settings.defaultBackend()),
  });
};

/** {@link MachineService.MachineService} with sandboxes alone, for tests and embedders. */
export const layer = (
  make: (capabilities: CapabilityManager.CapabilityManager) => MachineService.Provider,
): Layer.Layer<MachineService.MachineService, never, Capability.Service> =>
  Layer.unwrap(
    Effect.map(Capability.Service, (capabilities) => MachineService.layer([Effect.sync(() => make(capabilities))])),
  );

/** {@link MachineService.MachineService} with local sandboxes alone. */
export const layerLocal: Layer.Layer<MachineService.MachineService> = MachineService.layer([
  Effect.sync(providerLocal),
]);

const NO_LOCAL_RUNTIME = 'Local sandboxes need the desktop app, or Node or Bun.';

/** Reads the client's config and identity per call: both arrive once the client has initialized. */
const edgeContext = (capabilities: CapabilityManager.CapabilityManager) => (): EdgeContext => {
  const [config] = capabilities.getAll(ClientCapabilities.Config);
  const [identity] = capabilities.getAll(ClientCapabilities.IdentityService);
  if (!config || !identity) {
    throw new Error(`Sandbox EDGE backend: client ${config ? 'identity' : 'config'} is not available yet.`);
  }
  return { config, identity };
};

/**
 * The local backend: a contributed launcher is the host's own way to run sandboxes, so it wins;
 * otherwise they run in-process. Asking for local where nothing can run it is an error rather than a
 * silent fall back to EDGE, since the caller chose local to keep work off the network.
 */
const localBackend = (
  launcher: () => SandboxCapabilities.LocalLauncher | undefined,
): Effect.Effect<SandboxBackend.Backend, MachineService.MachineError> =>
  Effect.suspend(() => {
    const contributed = launcher();
    if (contributed) {
      return contributed.backend;
    }
    const direct = getLocalSandboxBackend();
    return direct
      ? Effect.succeed(direct)
      : Effect.fail(new MachineService.MachineError({ message: NO_LOCAL_RUNTIME }));
  });

const toLocation = (backend: Settings.Backend): MachineService.Location => (backend === 'local' ? 'local' : 'remote');

const envPreference = (): MachineService.Location | undefined => {
  const value = typeof process === 'undefined' ? undefined : process.env?.[SANDBOX_BACKEND_ENV];
  return value === 'local' || value === 'edge' ? toLocation(value) : undefined;
};

const unavailable = (kind: SandboxBackend.Backend['kind'], message: string): SandboxBackend.Backend => {
  const fail = () => Effect.fail(new MachineService.MachineError({ message }));
  return {
    kind,
    create: fail,
    exec: fail,
    readFileBytes: fail,
    writeFile: fail,
    listFiles: fail,
    exposePort: fail,
  };
};
