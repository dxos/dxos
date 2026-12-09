//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import type * as Schema from 'effect/Schema';
import type * as Scope from 'effect/Scope';
import * as Semaphore from 'effect/Semaphore';

import { BaseError } from '@dxos/errors';

import type { ServiceNotAvailableError } from './errors.ts';
import * as Service from './Service.ts';
import type * as ServiceBroker from './ServiceBroker.ts';

/** The registry could not answer: its catalog did not load, or it answered with nothing readable. */
export class ServiceRegistryError extends BaseError.extend(
  'ServiceRegistryError',
  'The service registry could not answer.',
) {}

/** What to look for in a registry; every field narrows the answer. */
export type SearchRequest = {
  /** Words that must all occur, case-insensitively, in a listing's key, title, description or categories. */
  readonly text?: string;
  /** One listing by its key. */
  readonly key?: string;
  /** The most listings to answer with; {@link DEFAULT_LIMIT} when absent. */
  readonly limit?: number;
};

export const DEFAULT_LIMIT = 10;

/** How many services a registry holds; a lower bound when `exact` is false. */
export type Size = {
  readonly count: number;
  readonly exact: boolean;
};

/**
 * What a registry hands out for a listing: the client of the listing's {@link Service.Dynamic} contract, one function
 * per listed method taking and returning plain JSON.
 */
export type Client = Service.Client<Service.DynamicShape>;

/** One method of a {@link Client}. */
export type Method = (payload: Schema.Json) => Effect.Effect<Schema.Json, Service.Failure>;

/**
 * A catalog of services too large to enumerate, such as an API marketplace. A broker never lists a registry's
 * services; it only searches them, and resolves a listing a search returned.
 */
export interface ServiceRegistry {
  /** Stable id, e.g. `apis.guru`; the `host` of every listing it returns and the prefix of each key. */
  readonly id: string;
  readonly name: string;
  /** The `AccessToken` source a call reads its token from in the space; absent for a registry that reads none. */
  readonly credential?: string;
  /** How many services the registry holds; absent when the registry cannot say without reading all of it. */
  readonly size?: Effect.Effect<Size, ServiceRegistryError>;
  /** One page of listings matching the request. */
  search(
    request: SearchRequest,
    context: ServiceBroker.ResolutionContext,
  ): Effect.Effect<readonly ServiceBroker.ServiceInfo[], ServiceRegistryError>;
  /** A client for a listing this registry returned. */
  resolve(
    info: ServiceBroker.ServiceInfo,
    context: ServiceBroker.ResolutionContext,
  ): Effect.Effect<Client, ServiceNotAvailableError, Scope.Scope>;
}

/** A registry's size, or `undefined` for one that states none. */
export const sizeOf = (registry: ServiceRegistry): Effect.Effect<Size | undefined, ServiceRegistryError> =>
  registry.size ?? Effect.succeed(undefined);

/** What every listing states about itself, so `Filter.props` can choose among them. */
export type Metadata = {
  readonly title: string;
  readonly description: string;
  /** The id of the registry that listed it. */
  readonly source: string;
  readonly categories?: readonly string[];
  /** Where the service is, or where to read about it. */
  readonly url?: string;
  /** What a call costs, in the registry's own terms. */
  readonly pricing?: Readonly<Record<string, Schema.Json>>;
  readonly [field: string]: Schema.Json | undefined;
};

/** The key a registry lists a service under: its local name, prefixed by the registry's id. */
export const keyOf = (registryId: string, name: string): string => `${registryId}/${name}`;

/** The registry-local name of a listing key, or `undefined` when the key is another registry's. */
export const nameOf = (registryId: string, key: string): string | undefined =>
  key.startsWith(`${registryId}/`) ? key.slice(registryId.length + 1) : undefined;

/**
 * A listing as a registry returns it: a contract with the `call` lifecycle, and the fields a broker fills for a host's
 * own providers fixed, since a registry's services are neither built nor served by any host.
 */
export const listing = (options: {
  readonly registry: string;
  /** The registry-local name; the key is {@link keyOf} it. */
  readonly name: string;
  readonly version?: string;
  readonly methods: readonly string[];
  readonly metadata: Metadata;
}): ServiceBroker.ServiceInfo => {
  const key = keyOf(options.registry, options.name);
  return {
    id: key,
    key,
    host: options.registry,
    lifecycle: 'call',
    kind: 'contract',
    ...(options.version !== undefined ? { version: options.version } : {}),
    metadata: dropUndefined(options.metadata),
    methods: [...options.methods],
    properties: [],
    events: [],
    requires: [],
    built: false,
    served: false,
    calls: 0,
  };
};

/** Fields left `undefined` are dropped, so the metadata is plain JSON a filter reads as absent. */
const dropUndefined = (metadata: Metadata): Readonly<Record<string, Schema.Json>> =>
  Object.fromEntries(
    Object.entries(metadata).flatMap(([field, value]) => (value === undefined ? [] : [[field, value]])),
  );

/**
 * Whether every word of `text` occurs, case-insensitively, in one of `fields`. No text matches everything.
 */
export const matches = (text: string | undefined, fields: readonly (string | undefined)[]): boolean => {
  const words = (text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return true;
  }
  const haystack = fields.filter(Boolean).join('\n').toLowerCase();
  return words.every((word) => haystack.includes(word));
};

/**
 * A registry's raw name for a method (an OpenAPI `operationId`, an MCP tool name) in lowerCamelCase, the form a script
 * calls it by: words split at punctuation and at case changes, e.g. `daily_forecast` → `dailyForecast` and
 * `Province` → `province`. A name that would start with a digit is prefixed with `_`.
 */
export const methodName = (raw: string): string => {
  const words = raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  const name = words
    .map((word, index) =>
      index === 0 ? word.toLowerCase() : `${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()}`,
    )
    .join('');
  return name.length === 0 ? 'call' : /^[0-9]/.test(name) ? `_${name}` : name;
};

/**
 * One distinct method name per entry, in order: each takes the first of its candidates (passed through
 * {@link methodName}) that no earlier entry took, and failing all of them the first candidate with the next free
 * numeric suffix, so the names are the same every time the same listing is read.
 */
export const methodNames = (candidates: readonly (readonly string[])[]): string[] => {
  const taken = new Set<string>();
  return candidates.map((options) => {
    const names = options.map(methodName);
    const free = names.find((name) => !taken.has(name));
    const base = names[0] ?? 'call';
    let name = free;
    for (let suffix = 2; name === undefined; suffix++) {
      name = taken.has(`${base}${suffix}`) ? undefined : `${base}${suffix}`;
    }
    taken.add(name);
    return name;
  });
};

/** The request's limit, clamped to at least one. */
export const limitOf = (request: SearchRequest): number => Math.max(1, Math.floor(request.limit ?? DEFAULT_LIMIT));

/** A method's failure, as a contract method reports one. */
export const callError = (key: string, member: string, cause: unknown): Service.CallError =>
  new Service.CallError({
    message: cause instanceof Error ? cause.message : String(cause),
    cause,
    context: { key, member },
  });

/**
 * Builds the client of a listing from one implementation shared by every method: the listing's methods, each failing
 * with a {@link Service.CallError} that names it.
 */
export const client = (
  info: ServiceBroker.ServiceInfo,
  call: (method: string, payload: Schema.Json) => Effect.Effect<Schema.Json, unknown>,
): Client =>
  Object.fromEntries(
    info.methods.map((method): [string, Method] => [
      method,
      (payload) =>
        call(method, payload).pipe(
          Effect.mapError((cause) => (cause instanceof Service.CallError ? cause : callError(info.key, method, cause))),
        ),
    ]),
  );

/**
 * Holds the first successful run of `effect` and shares it with every later one, so a catalog loads once per
 * registry. Concurrent first runs wait for one load; a failure is not kept, so the next run tries again.
 */
export const cached = <A, E>(effect: Effect.Effect<A, E>): Effect.Effect<A, E> => {
  const lock = Semaphore.makeUnsafe(1);
  let value: { readonly current: A } | undefined;
  return Effect.suspend(() =>
    value
      ? Effect.succeed(value.current)
      : lock.withPermit(
          Effect.suspend(() =>
            value
              ? Effect.succeed(value.current)
              : Effect.tap(effect, (current) =>
                  Effect.sync(() => {
                    value = { current };
                  }),
                ),
          ),
        ),
  );
};
