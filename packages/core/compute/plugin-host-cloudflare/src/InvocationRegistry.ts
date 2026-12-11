//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Layer from 'effect/Layer';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import type * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import * as MachineService from '@dxos/compute/MachineService';
import * as Operation from '@dxos/compute/Operation';
import * as Service from '@dxos/compute/Service';
import * as Skill from '@dxos/compute/Skill';
import { type Entity, Obj } from '@dxos/echo';
import { log } from '@dxos/log';
import { type PluginProtocol } from '@dxos/protocols';

import type * as PluginActivation from './PluginActivation.ts';
import * as RegistrySource from './RegistrySource.ts';
import * as TypeSource from './TypeSource.ts';

/**
 * The primary's skills, which a skill bound by registry URI resolves through first, and its operation records, which
 * the tool resolver projects a skill's tools from. Every other plugin's come from EDGE's registry ({@link edgeRegistry}).
 */
export const registryEntities = (activation: PluginActivation.Activation): Entity.Unknown[] => [
  // Made per invocation: `make()` mints ids, which workerd allows only inside a request.
  ...activation.skills.map((definition) => definition.make()),
  ...activation.operationHandlers.flatMap(operationRecord),
];

/**
 * EDGE's registry as the invocation registry's source, so a registry query or URI reaches whichever enabled plugin
 * publishes the entity; an EDGE that serves only `TYPE_REGISTRY` resolves types alone. The primary's entities, already
 * registered, win for a key both hold.
 */
export const edgeRegistry = (
  env: PluginProtocol.Env,
  own: readonly Entity.Unknown[],
): RegistrySource.Source | undefined => {
  if (env.REGISTRY !== undefined) {
    return RegistrySource.fromRegistry(env.REGISTRY, {
      skills: new Set(
        own.flatMap((entity) => (Obj.instanceOf(Skill.Skill, entity) ? keyOf(Skill.getKey(entity)) : [])),
      ),
      operations: new Set(
        own.flatMap((entity) =>
          Obj.instanceOf(Operation.PersistentOperation, entity) ? keyOf(Operation.getKey(entity)) : [],
        ),
      ),
    });
  }
  return env.TYPE_REGISTRY === undefined ? undefined : { resolve: TypeSource.fromRegistry(env.TYPE_REGISTRY) };
};

/** A registry key without the `dxn:` prefix, or none. */
const keyOf = (key: string | undefined): string[] => (key === undefined ? [] : [RegistrySource.bareKey(key)]);

/**
 * An operation's registry record, as `registry-sync` publishes it: none for a `skipRegistry` operation, which is hidden
 * from agents, or for one whose schema cannot be serialized, which would otherwise fail every invocation.
 */
const operationRecord = (handler: Operation.WithHandler<Operation.Definition.Any>): Operation.PersistentOperation[] => {
  if (handler.meta.skipRegistry) {
    return [];
  }
  try {
    // Built from typed definitions, so schema validation would only re-check the compiler.
    return [Operation.serialize(handler, { skipValidation: true })];
  } catch (error) {
    log.warn('operation not registered: its schema cannot be serialized', { key: handler.meta.key, error });
    return [];
  }
};

/**
 * The plugins' capability manager, which operations that read contributed capabilities require, and the machines the
 * plugins contribute (EDGE has no host of its own), unless EDGE serves the invocation a `MachineService` of its own.
 */
export const capabilityProviders = (
  capabilities: CapabilityManager.CapabilityManager,
  served: readonly string[],
): Service.AnyProvider[] => [
  Service.provide(Capability.Service, {
    lifecycle: 'application',
    make: () => Layer.succeed(Capability.Service, capabilities),
  }),
  ...(served.includes(MachineService.MachineService.key)
    ? []
    : [
        Service.provide(MachineService.MachineService, {
          lifecycle: 'application',
          make: () => MachineService.layer(capabilities.getAll(Capabilities.MachineProvider)),
        }),
      ]),
];
