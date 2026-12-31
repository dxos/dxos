//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import * as ComputeService from '@dxos/compute/Service';

import * as Service from './Service.ts';

/** The constructor a worker's entrypoints extend: `WorkerEntrypoint` from `cloudflare:workers`, passed in by the build. */
export type EntrypointBase = abstract new (...args: any[]) => object;

/** What the adapter makes from a `dxos` service: an entrypoint class per contract, by name. */
export type Entrypoints<Base extends EntrypointBase> = Record<string, Base>;

/** Why a `dxos` service cannot be adapted to the hosted wire. */
export class AdapterError extends Error {
  override readonly name = 'ServiceAdapterError';
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** The providers a `dxos` module default-exports, one or several. */
export const providersOf = (exported: unknown): readonly ComputeService.AnyProvider[] => {
  const list = Array.isArray(exported) ? exported : [exported];
  for (const provider of list) {
    if (!isRecord(provider) || typeof provider.make !== 'function' || !('tag' in provider)) {
      throw new AdapterError('The module does not default-export a provider made by Service.provide.');
    }
  }
  return list;
};

/**
 * Checks that every contract has one provider the hosted wire can build: the `call` lifecycle and no requirements, since
 * a hosted service holds no bindings to satisfy them with.
 */
export const check = (
  providers: readonly ComputeService.AnyProvider[],
  contracts: readonly ComputeService.AnyContract[],
): Map<string, ComputeService.AnyProvider> => {
  const byKey = new Map<string, ComputeService.AnyProvider>();
  for (const contract of contracts) {
    const provider = providers.find((candidate) => candidate.tag.key === contract.key);
    if (!provider) {
      throw new AdapterError(`No provider for ${contract.key}.`);
    }
    if (provider.lifecycle !== 'call') {
      throw new AdapterError(
        `${contract.key}: a hosted service is built per call; the provider is ${provider.lifecycle}.`,
      );
    }
    if (provider.requires.length > 0) {
      throw new AdapterError(
        `${contract.key}: the provider requires ${provider.requires.map((required) => required.key).join(', ')}, which a hosted service cannot supply.`,
      );
    }
    byKey.set(contract.key, provider);
  }
  return byKey;
};

/**
 * The context a provider `check` accepted is built in. An erased provider's layer requires `unknown`, and `check`
 * refused every requirement, so a context whose one entry is keyed `unknown` satisfies it without a cast.
 */
const NoRequirements = Context.Service<unknown, undefined>('@dxos/service-framework/NoRequirements');
const NO_REQUIREMENTS = Context.make(NoRequirements, undefined);

/** Builds a provider that `check` accepted, in the caller's scope. */
export const build = (provider: ComputeService.AnyProvider, hostId: string) =>
  Layer.build(provider.make({ hostId })).pipe(Effect.provideContext(NO_REQUIREMENTS));

/**
 * Calls one method of a provider with its payload as JSON: builds the provider for the call, runs the contract's JSON
 * handler and disposes the provider. The result is JSON; a failure rejects with the provider's message.
 */
export const invoke = async (
  provider: ComputeService.AnyProvider,
  contract: ComputeService.AnyContract,
  method: string,
  payload: unknown,
): Promise<unknown> => {
  const exit = await Effect.runPromiseExit(
    Effect.scoped(
      Effect.gen(function* () {
        const built = yield* build(provider, 'edge');
        const implementation = Context.getOption(built, provider.tag);
        if (Option.isNone(implementation) || !isRecord(implementation.value)) {
          return yield* Effect.fail({ message: `The provider ${provider.id} did not provide ${contract.key}.` });
        }
        const handler = ComputeService.toHandlers(contract, implementation.value)[
          ComputeService.tag(contract.key, 'json', method)
        ];
        if (!handler) {
          return yield* Effect.fail({ message: `${contract.key} has no method ${method}.` });
        }
        const result = handler(payload);
        if (!Effect.isEffect(result)) {
          return yield* Effect.fail({ message: `${contract.key}.${method} did not return an effect.` });
        }
        // The handler is read by tag, so its requirements are erased too; a JSON handler requires nothing.
        return yield* result.pipe(Effect.provideContext(NO_REQUIREMENTS));
      }),
    ),
  );
  if (Exit.isSuccess(exit)) {
    return exit.value;
  }
  const failure = Exit.findErrorOption(exit);
  throw new Error(
    Option.isSome(failure) && isRecord(failure.value) && typeof failure.value.message === 'string'
      ? failure.value.message
      : `${contract.key}.${method} failed.`,
  );
};

/**
 * One entrypoint class per contract, extending `Base`, with one method per contract method: the hosted wire. The build
 * exports each under the name the manifest gives it.
 */
export const entrypoints = <Base extends EntrypointBase>(
  Base: Base,
  exported: unknown,
  contracts: readonly ComputeService.AnyContract[],
): Entrypoints<Base> => {
  const providers = check(providersOf(exported), contracts);
  const classes: Entrypoints<Base> = {};
  for (const contract of contracts) {
    const provider = providers.get(contract.key);
    if (!provider) {
      continue;
    }
    const name = Service.entrypointName(contract.key);
    // A subclass per contract, so the methods added below do not touch `Base` itself.
    abstract class Entrypoint extends Base {}
    Object.defineProperty(Entrypoint, 'name', { value: name });
    for (const method of Object.keys(contract.shape.methods)) {
      Object.defineProperty(Entrypoint.prototype, method, {
        value: (payload: unknown) => invoke(provider, contract, method, payload),
        writable: false,
        enumerable: false,
      });
    }
    classes[name] = Entrypoint;
  }
  return classes;
};
