//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import type * as Service from '@dxos/compute/Service';

import * as ServiceAdapter from './ServiceAdapter.ts';
import type * as ServiceClient from './ServiceClient.ts';

/**
 * Provides `contract` in process from a `dxos` service's module, in a browser or in Node: a consumer yields the
 * contract and calls the provider with no wire in between.
 */
export const layer = <Key extends string, S extends Service.Shape>(
  contract: Service.Contract<Key, S>,
  exported: unknown,
): Layer.Layer<Service.Requirement<Key>> =>
  Layer.effect(
    contract,
    Effect.gen(function* () {
      const provider = ServiceAdapter.check(ServiceAdapter.providersOf(exported), [contract]).get(contract.key);
      if (!provider) {
        return yield* Effect.die(new ServiceAdapter.AdapterError(`No provider for ${contract.key}.`));
      }
      const built = yield* ServiceAdapter.build(provider, 'local');
      const implementation = Context.getOption(built, contract);
      if (Option.isNone(implementation)) {
        return yield* Effect.die(new ServiceAdapter.AdapterError(`The provider did not provide ${contract.key}.`));
      }
      return implementation.value;
    }),
  );

/** Calls a `dxos` service's module in process over the JSON wire, as the hosted adapter does. */
export const transport =
  (contracts: readonly Service.AnyContract[], exported: unknown): ServiceClient.Transport =>
  async ({ contract: key, method, payload }) => {
    const contract = contracts.find((candidate) => candidate.key === key);
    const provider = ServiceAdapter.check(ServiceAdapter.providersOf(exported), contracts).get(key);
    if (!contract || !provider) {
      throw new Error(`The service does not implement ${key}.`);
    }
    return ServiceAdapter.invoke(provider, contract, method, payload);
  };
