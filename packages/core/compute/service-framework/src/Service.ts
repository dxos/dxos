//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Schema from 'effect/Schema';

import type * as Service from '@dxos/compute/Service';

/** What a service states about itself; the registry lists it and keys the service by `key`. */
export type Meta = {
  /** An NSID, distinct from the keys of the contracts the service implements. */
  readonly key: string;
  readonly name: string;
  readonly description?: string;
  readonly author?: string;
  readonly source?: string;
  readonly homePage?: string;
  readonly icon?: { readonly key: string; readonly hue?: string };
  readonly tags?: readonly string[];
  /** A `.mdl` file in the project. */
  readonly spec?: string;
};

/** A module whose default export is a provider made by `Service.provide`, or an array of them. */
export type DxosRuntime = {
  readonly kind: 'dxos';
  readonly main: string;
};

/** A Cloudflare worker module; each contract is implemented by the `WorkerEntrypoint` export named for it. */
export type WorkerRuntime = {
  readonly kind: 'worker';
  readonly main: string;
  /** Contract key to the name of the `WorkerEntrypoint` export that implements it. */
  readonly entrypoints: Readonly<Record<string, string>>;
  /** Replaces the default single-module bundle: `command` runs in the project and leaves its modules in `output`. */
  readonly build?: { readonly command: string; readonly output: string };
};

/** A worker the author deployed, possibly under another Cloudflare account, which answers the external wire. */
export type ExternalRuntime = {
  readonly kind: 'external';
  readonly url: string;
};

export type Runtime = DxosRuntime | WorkerRuntime | ExternalRuntime;

/** The default export of a service's `dx.config.ts`. */
export type ServiceConfig = {
  readonly service: Meta;
  readonly contracts: readonly Service.AnyContract[];
  readonly runtime: Runtime;
};

/** Why a config cannot be made. */
export class ConfigError extends Error {
  override readonly name = 'ServiceConfigError';
}

/**
 * Checks a config and returns it as given.
 *
 * @example
 * ```ts
 * // dx.config.ts
 * export default Service.config({
 *   service: { key: 'org.dxos.service.textStats', name: 'Text stats' },
 *   contracts: [TextStats],
 *   runtime: Service.dxos({ main: './src/service.ts' }),
 * });
 * ```
 */
export const config = <const C extends ServiceConfig>(options: C): C => {
  if (options.contracts.length === 0) {
    throw new ConfigError(`${options.service.key}: a service implements at least one contract.`);
  }
  for (const contract of options.contracts) {
    for (const [name, method] of Object.entries(contract.shape.methods)) {
      if (method.stream === true) {
        throw new ConfigError(`${options.service.key}: ${contract.key}.${name} streams, which no flavour carries yet.`);
      }
    }
    const unsupported = [...Object.keys(contract.shape.properties), ...Object.keys(contract.shape.events)];
    if (unsupported.length > 0) {
      throw new ConfigError(
        `${options.service.key}: ${contract.key} has properties or events (${unsupported.join(', ')}), which no flavour carries yet.`,
      );
    }
  }
  if (options.runtime.kind === 'worker') {
    const named = new Set(options.contracts.map((contract) => contract.key));
    for (const key of named) {
      if (!options.runtime.entrypoints[key]) {
        throw new ConfigError(`${options.service.key}: no entrypoint for contract ${key}.`);
      }
    }
    for (const key of Object.keys(options.runtime.entrypoints)) {
      if (!named.has(key)) {
        throw new ConfigError(`${options.service.key}: entrypoint for ${key}, which the service does not implement.`);
      }
    }
  }
  return options;
};

/** The `dxos` flavour: `main` default-exports `Service.provide`. */
export const dxos = (options: { readonly main: string }): DxosRuntime => ({ kind: 'dxos', main: options.main });

/** The `worker` flavour: `main` is Cloudflare syntax only. */
export const worker = (options: Omit<WorkerRuntime, 'kind'>): WorkerRuntime => ({ kind: 'worker', ...options });

/** The `external` flavour: nothing to build; `url` is called over HTTPS. */
export const external = (options: { readonly url: string }): ExternalRuntime => ({
  kind: 'external',
  url: options.url,
});

/** Whether a module's default export is a service config. */
export const isConfig = (value: unknown): value is ServiceConfig =>
  typeof value === 'object' &&
  value !== null &&
  'service' in value &&
  'contracts' in value &&
  'runtime' in value &&
  Array.isArray(value.contracts);

type Encoded<S> = Schema.Codec.Encoded<S>;

/**
 * The methods a `worker` service's entrypoint implements for contract `C`: each takes the payload and returns the
 * result in their encoded (JSON) form.
 */
export type Native<C extends { readonly shape: Service.Shape }> = {
  readonly [K in keyof C['shape']['methods']]: (
    payload: Encoded<C['shape']['methods'][K]['payload']>,
  ) => Promise<Encoded<C['shape']['methods'][K]['success']>> | Encoded<C['shape']['methods'][K]['success']>;
};

/** The default name of the entrypoint the adapter generates for a contract. */
export const entrypointName = (contractKey: string): string =>
  contractKey
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join('') + 'Entrypoint';
