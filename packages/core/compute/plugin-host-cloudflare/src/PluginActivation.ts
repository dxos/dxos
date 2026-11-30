//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import type { OpaqueToolkit } from '@dxos/ai';
import * as ActivationEvent from '@dxos/app-framework/ActivationEvent';
import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import type * as Capability from '@dxos/app-framework/Capability';
import type * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import type * as Plugin from '@dxos/app-framework/Plugin';
import * as PluginManager from '@dxos/app-framework/PluginManager';
import * as AppActivationEvents from '@dxos/app-toolkit/AppActivationEvents';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import type * as Hook from '@dxos/compute/Hook';
import type * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Service from '@dxos/compute/Service';
import type * as Skill from '@dxos/compute/Skill';
import { Type } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';

import * as FileStorage from './FileStorage.ts';
import * as ServiceCarrier from './ServiceCarrier.ts';

/** The plugin a bundle publishes. It runs alone on EDGE: plugins share types and definitions, never capabilities. */
export type Plugins = {
  readonly primary: Plugin.Plugin;
};

/**
 * What a host reads from its activated plugins.
 *
 * A bundle publishes what its plugin contributes, activated alone.
 */
export type Activation = {
  readonly primary: Plugin.Plugin;
  readonly capabilities: CapabilityManager.CapabilityManager;
  /** ECHO types the primary contributes. */
  readonly types: readonly Type.AnyEntity[];
  /** ECHO types every activated plugin contributes, registered with every space-scoped invocation. */
  readonly registeredTypes: readonly Type.AnyEntity[];
  /** Instantiate per invocation: `make()` mints ids with `crypto.getRandomValues()`, allowed only inside a request. */
  readonly skills: readonly Skill.Definition[];
  /** The primary's lifecycle hooks. */
  readonly hooks: readonly Hook.Definition[];
  readonly toolkits: readonly OpaqueToolkit.OpaqueToolkit[];
  /**
   * The primary's operations, the only ones the release serves, and the carrier of each contract the primary
   * provides. Each handler is given the clients of the contracts its operation lists.
   */
  readonly operationHandlers: readonly Operation.WithHandler<Operation.Definition.Any>[];
  /** The contracts the primary provides to other plugins. */
  readonly services: readonly Service.AnyProvider[];
  readonly failures: readonly PluginManager.PluginFailure[];
};

/**
 * Activates a release's plugins the way a headless host does: Startup, Idle and AssistantStart, with no React tree.
 * The host's own plugins activate beside the primary and contribute only what EDGE provides every bundle, such as its
 * default file storage; the catalog reads the primary's contributions alone.
 *
 * Must run inside a request: the plugin manager schedules Effect fibers that use timers, which workerd disallows in
 * global scope.
 */
export const activate = async (release: Plugins): Promise<Activation> => {
  const plugins = [release.primary, FileStorage.makePlugin()];
  const manager = PluginManager.make({
    pluginLoader: (id: string) =>
      Effect.sync(() => {
        const plugin = plugins.find((entry) => entry.meta.profile.key === id);
        invariant(plugin, `Plugin not found: ${id}`);
        return { plugin };
      }),
    plugins,
    enabled: plugins.map((plugin) => plugin.meta.profile.key),
  });

  await EffectEx.runAndForwardErrors(
    Effect.all([
      manager.activate(ActivationEvents.Startup),
      // Operation handlers and schema modules default to Idle.
      manager.activate(ActivationEvents.Idle),
      // Skills default to AssistantStart; without it a headless host registers none.
      manager.activate(AppActivationEvents.AssistantStart),
      // A plugin's own start event, which Composer fires and nothing here did: plugin-thread registers its local
      // channel backend on it, so without it `thread.appendChannelMessage` finds no backend for a channel the same
      // bundle just created.
      manager.activate(ActivationEvent.pluginStart(release.primary.meta.profile.key)),
    ]).pipe(Effect.scoped),
  );

  const primaryModules = new Set(release.primary.modules.map((module) => module.id));
  const ofPrimary = <T>(capability: Capability.InterfaceDef<T>): T[] =>
    Object.entries(manager.registry.get(manager.capabilities.atomByModule(capability))).flatMap(([moduleId, values]) =>
      primaryModules.has(moduleId) ? values : [],
    );

  const services = ofPrimary(Capabilities.ServiceProvider).filter((provider) => {
    const reason = ServiceCarrier.unserved(provider);
    if (reason !== undefined) {
      log.warn('service provider is not served on EDGE', { provider: provider.id, reason });
    }
    return reason === undefined;
  });
  const operationHandlers = [
    ...(await OperationHandlerSet.merge(...ofPrimary(Capabilities.OperationHandler)).getHandlers()),
    ...services.flatMap((provider) =>
      Service.isContract(provider.tag) ? [ServiceCarrier.handler(provider, provider.tag)] : [],
    ),
  ].map(ServiceCarrier.withContracts);

  return {
    primary: release.primary,
    capabilities: manager.capabilities,
    types: dedupeBy(ofPrimary(AppCapabilities.Schema).flat(), (type) => Type.getTypename(type)),
    registeredTypes: dedupeBy(manager.capabilities.getAll(AppCapabilities.Schema).flat(), (type) =>
      Type.getTypename(type),
    ),
    // A plugin may contribute one skill twice; the MCP projection rejects a repeated prompt name.
    skills: dedupeBy(ofPrimary(AppCapabilities.SkillDefinition), ({ key }) => String(key)),
    hooks: dedupeBy(ofPrimary(AppCapabilities.HookDefinition), ({ key }) => key),
    toolkits: manager.capabilities.getAll(AppCapabilities.Toolkit),
    operationHandlers,
    services,
    failures: manager.getFailed(),
  };
};

/** Keeps the first entry per key. */
const dedupeBy = <T>(values: readonly T[], keyOf: (value: T) => string): T[] => {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = keyOf(value);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
};
