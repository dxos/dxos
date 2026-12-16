//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as PluginNS from '@dxos/app-framework/Plugin';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { yieldOrContinue } from '@dxos/async';
import * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import { type Obj } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';

import { pluginKeyOf, pluginSpecEntities, withPluginSpec } from './plugin-specs.ts';

/**
 * Syncs plugin capability contributions into `client.graph.registry`.
 *
 * Watches capability atoms and imperatively adds entities to the
 * hypergraph registry when they change:
 * - {@link AppCapabilities.SkillDefinition} → instantiates each skill via `def.make()`, linking its plugin's bundled
 *   spec as the `spec` resource.
 * - {@link AppCapabilities.PluginAsset} → registers each plugin's bundled spec as a keyed `Spec`.
 * - {@link Capabilities.OperationHandler} → serializes each handler via `Operation.serialize`.
 *
 * Skill DB copies (stored in a space when a skill is "enabled") are treated as
 * user forks and are not overwritten. The registry is always used as the source of truth
 * for skill instructions at request time — see `formatSystemPrompt` in `@dxos/assistant`.
 *
 * Note: the plugin framework does not yet expose a teardown hook for capability
 * modules (see the TODO in process-manager-capability.ts), so the subscriptions
 * are not explicitly cancelled. They are effectively scoped to the client's lifetime.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const client = yield* ClientCapabilities.Client;
    const atomRegistry = yield* Capabilities.AtomRegistry;

    //
    // Skill registration.
    //

    const manager = yield* PluginNS.Service;
    const skillDefinitionsAtom = yield* Capability.atomByModule(AppCapabilities.SkillDefinition);
    const prevSkillKeys = new Set<string>();
    // A plugin that bundles a spec links it into each of its skills; the spec itself is registered once it loads.
    const specPlugins = () =>
      new Map(
        atomRegistry
          .get(manager.plugins)
          .flatMap(({ meta: { profile } }) => (profile.spec === undefined ? [] : [[profile.key, profile] as const])),
      );

    atomRegistry.subscribe(
      skillDefinitionsAtom,
      (byModule) => {
        const withSpecs = specPlugins();
        const fresh: Obj.Unknown[] = [];
        for (const [moduleId, definitions] of Object.entries(byModule)) {
          const pluginKey = pluginKeyOf(moduleId);
          for (const def of definitions) {
            if (!prevSkillKeys.has(def.key)) {
              prevSkillKeys.add(def.key);
              const skill = def.make();
              fresh.push(
                ...Skill.registryEntities(withSpecs.has(pluginKey) ? withPluginSpec(skill, pluginKey) : skill),
              );
            }
          }
        }
        if (fresh.length > 0) {
          client.graph.registry.add(fresh);
        }
      },
      { immediate: true },
    );

    //
    // Plugin spec registration.
    //

    const pluginAssetsAtom = yield* Capability.atom(AppCapabilities.PluginAsset);
    const prevSpecKeys = new Set<string>();
    atomRegistry.subscribe(
      pluginAssetsAtom,
      (assets) => {
        const withSpecs = specPlugins();
        const fresh: Obj.Unknown[] = [];
        for (const asset of assets) {
          const profile = withSpecs.get(asset.pluginId);
          if (profile?.spec === asset.path && !prevSpecKeys.has(asset.pluginId)) {
            prevSpecKeys.add(asset.pluginId);
            fresh.push(...pluginSpecEntities(asset, profile.name));
          }
        }
        if (fresh.length > 0) {
          client.graph.registry.add(fresh);
        }
      },
      { immediate: true },
    );
    // Asset modules wait for this event; nothing reads a spec at boot, so it waits for the browser to go idle.
    void whenIdle().then(() => EffectEx.runDetached(manager.activate(ActivationEvents.PluginAssetsRequested)));

    //
    // Operation registration.
    //

    const operationHandlersAtom = yield* Capability.atom(Capabilities.OperationHandler);
    const prevOperationKeys = new Set<string>();

    // Serializing every operation costs ~150ms of main thread; nothing reads the records during boot,
    // so the first sync waits for the browser to go idle rather than competing with first render.
    let syncing = whenIdle();
    atomRegistry.subscribe(
      operationHandlersAtom,
      (handlerSets) => {
        syncing = syncing.then(async () => {
          try {
            // Serialization needs only the definitions: keyed sets enumerate them without loading
            // any handler body (per-operation loading); unkeyed sets still force their handlers.
            const handlers = (
              await Promise.all(handlerSets.map((set) => (set.definitions ? set.definitions() : set.getHandlers())))
            ).flat();
            const seenKeys = new Set<string>();
            const batch: Operation.PersistentOperation[] = [];
            for (const handler of handlers) {
              const key = handler.meta.key;
              if (!key) {
                log.warn('skipping operation handler without key');
                continue;
              }
              if (seenKeys.has(key)) {
                log('skipping duplicate operation', { key });
                continue;
              }
              seenKeys.add(key);
              if (prevOperationKeys.has(key)) {
                continue;
              }
              if (handler.meta.skipRegistry) {
                prevOperationKeys.add(key);
                continue;
              }
              try {
                // Built from typed definitions, so schema validation would only re-check the compiler.
                batch.push(Operation.serialize(handler, { skipValidation: true }));
              } catch {
                log.verbose('skipping operation with unserializable schema', { key });
                prevOperationKeys.add(key);
              }
              await yieldOrContinue('idle');
            }
            if (batch.length > 0) {
              client.graph.registry.add(batch);
              for (const operation of batch) {
                const operationKey = Operation.getKey(operation);
                if (operationKey) {
                  prevOperationKeys.add(operationKey);
                }
              }
            }
          } catch (error) {
            log.catch(error);
          }
        });
      },
      { immediate: true },
    );

    return [];
  }),
);

const IDLE_TIMEOUT_MS = 10_000;

/** Resolves on the next idle period where the host has `requestIdleCallback` (browsers), at once otherwise. */
const whenIdle = (): Promise<void> =>
  typeof requestIdleCallback === 'function'
    ? new Promise((resolve) => requestIdleCallback(() => resolve(), { timeout: IDLE_TIMEOUT_MS }))
    : Promise.resolve();
