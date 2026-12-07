//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Result from 'effect/Result';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';
import * as Stream from 'effect/Stream';

import type { SpaceId, URI } from '@dxos/keys';

import { ServiceNotAvailableError } from './errors.ts';
import * as Process from './Process.ts';
import * as Service from './Service.ts';

const ServiceBrokerTypeId = '~@dxos/functions/ServiceBroker' as const;
type ServiceBrokerTypeId = typeof ServiceBrokerTypeId;

export interface ServiceBroker {
  readonly [ServiceBrokerTypeId]: ServiceBrokerTypeId;

  /**
   * Resolve a set of services identified by their tags.
   * Returns a Context containing all requested services, or fails with ServiceNotAvailableError.
   */
  resolve<Tag extends Context.Key<any, any>>(
    tag: Tag,
    context: ResolutionContext,
  ): Effect.Effect<Context.Service.Shape<Tag>, ServiceNotAvailableError, Scope.Scope>;

  /**
   * The services this resolver reaches, as it describes them now and as that changes. A resolver
   * that cannot describe what it reaches lists nothing.
   */
  readonly services: Services;
}

/** A live list of {@link ServiceInfo}: its current value, and every later one (the current first). */
export interface Services {
  readonly get: Effect.Effect<readonly ServiceInfo[]>;
  readonly changes: Stream.Stream<readonly ServiceInfo[]>;
}

//
// Service descriptions
//

/**
 * Where a provider's requirement is bound: a provider in the same host (`local`), something the
 * host itself supplies (`host`), a contract another host serves over rpc (`remote`), or nothing.
 */
export const Binding = Schema.Literals(['local', 'host', 'remote', 'missing']);
export type Binding = Schema.Schema.Type<typeof Binding>;

export const Requirement = Schema.Struct({
  key: Schema.String,
  binding: Binding,
});
export type Requirement = Schema.Schema.Type<typeof Requirement>;

/** One provider a resolver reaches, in its own host or another. */
export const ServiceInfo = Schema.Struct({
  id: Schema.String,
  key: Schema.String,
  host: Schema.String,
  lifecycle: Schema.String,
  /** A contract is reachable over rpc; a plain tag only by reference, in its own host. */
  kind: Schema.Literals(['contract', 'tag']),
  version: Schema.optional(Schema.String),
  /** The key of the contract an instance provides, when several providers share one contract. */
  contract: Schema.optional(Schema.String),
  /** What the provider states about itself, encoded by its contract's metadata schema. */
  metadata: Schema.optional(Schema.Unknown),
  methods: Schema.Array(Schema.String),
  properties: Schema.Array(Schema.String),
  events: Schema.Array(Schema.String),
  requires: Schema.Array(Requirement),
  /** Whether the host has built it, which it does on first resolution. */
  built: Schema.Boolean,
  /** Whether its host serves it over rpc to other hosts; only a served contract resolves remotely. */
  served: Schema.Boolean,
  /** Calls to its contract methods, where the host counts them. */
  calls: Schema.Number,
});
export type ServiceInfo = Schema.Schema.Type<typeof ServiceInfo>;

export type DescribeOptions = {
  readonly hostId: string;
  readonly providers: readonly Service.AnyProvider[];
  /** The providers the host has built so far. */
  readonly built: readonly Service.AnyProvider[];
  /** Keys the host itself supplies, outside its providers. */
  readonly hostKeys: ReadonlySet<string>;
  /** Contract keys an upstream host serves. */
  readonly upstreamKeys?: ReadonlySet<string>;
  /** Calls per provider, by identity like `built`. */
  readonly calls?: ReadonlyMap<Service.AnyProvider, number>;
  /** The providers the host serves over rpc. */
  readonly served?: ReadonlySet<Service.AnyProvider>;
};

const LIFECYCLE_RANK: Record<Service.Lifecycle, number> = { application: 0, space: 1, process: 2, call: 3 };

/**
 * Describes a host's providers. Each requirement is bound in the order a host binds it: a provider
 * of the same host, then the host itself, then upstream.
 */
export const describe = ({
  hostId,
  providers,
  built,
  hostKeys,
  upstreamKeys = new Set(),
  calls = new Map(),
  served = new Set(),
}: DescribeOptions): ServiceInfo[] => {
  // By identity, not id: two providers of one tag share the default id.
  const builtProviders = new Set(built);
  // A provider can stand on one of a broader lifecycle, never a narrower one; a `call` provider is another host's.
  const canSupply = (provider: Service.AnyProvider, consumer: Service.AnyProvider) =>
    provider.lifecycle !== 'call' && LIFECYCLE_RANK[provider.lifecycle] <= LIFECYCLE_RANK[consumer.lifecycle];
  const bindingOf = (key: string, consumer: Service.AnyProvider): Binding =>
    providers.some((provider) => provider.tag.key === key && canSupply(provider, consumer))
      ? 'local'
      : hostKeys.has(key)
        ? 'host'
        : upstreamKeys.has(key)
          ? 'remote'
          : 'missing';
  return providers.map((provider) => {
    const tag = provider.tag;
    const contract = Service.isContract(tag) ? tag : undefined;
    return {
      id: provider.id,
      key: tag.key,
      host: hostId,
      lifecycle: provider.lifecycle,
      kind: contract ? 'contract' : 'tag',
      version: contract?.version,
      ...(contract?.contract !== undefined ? { contract: contract.contract } : {}),
      ...(provider.metadata !== undefined ? { metadata: provider.metadata } : {}),
      methods: contract ? Object.keys(contract.shape.methods) : [],
      properties: contract ? Object.keys(contract.shape.properties) : [],
      events: contract ? Object.keys(contract.shape.events) : [],
      requires: provider.requires.map((required) => ({
        key: required.key,
        binding: bindingOf(required.key, provider),
      })),
      built: builtProviders.has(provider),
      served: served.has(provider),
      calls: calls.get(provider) ?? 0,
    };
  });
};

/** Lists nothing, for a resolver that cannot describe what it reaches. */
export const noServices: Services = { get: Effect.succeed([]), changes: Stream.make([]) };

/** The lists of several resolvers as one, in order. */
const concatServices = (lists: readonly Services[]): Services =>
  lists.length === 0
    ? noServices
    : {
        get: Effect.map(Effect.all(lists.map((list) => list.get)), (all) => all.flat()),
        changes: Stream.map(Stream.zipLatestAll(...lists.map((list) => list.changes)), (all) => all.flat()),
      };

/**
 * Tag for the ServiceBroker service.
 */
export const ServiceBroker = Context.Service<ServiceBroker>('@dxos/functions/ServiceBroker');

export const resolve: {
  <Tag extends Context.Key<any, any>>(
    tag: Tag,
    context: ResolutionContext,
  ): Effect.Effect<Context.Service.Shape<Tag>, ServiceNotAvailableError, Scope.Scope | ServiceBroker>;
} = (...args: Parameters<Context.Service.Shape<typeof ServiceBroker>['resolve']>) =>
  ServiceBroker.use((service) => service.resolve(...args));

/**
 * Resolves `tag` through the {@link ServiceBroker} in context, under that broker's own resolution context.
 *
 * What code running as a process (a script, a code-mode `eval`) calls: the broker a process holds is
 * {@link bind}-bound to the process, so the code names only the service it wants.
 *
 * @example
 * ```ts
 * const Clock = Context.Service<{ now: () => number }>('com.example/Clock');
 * const clock = yield* ServiceBroker.get(Clock);
 * ```
 */
export const get = <Tag extends Context.Key<any, any>>(
  tag: Tag,
): Effect.Effect<Context.Service.Shape<Tag>, ServiceNotAvailableError, Scope.Scope | ServiceBroker> => resolve(tag, {});

/** One provider of a contract a {@link query} found: what it states about itself, and how to reach it. */
export interface Handle<Key extends string, S extends Service.Shape, M extends Service.Wire | undefined> {
  readonly info: ServiceInfo;
  /** Decoded by the contract's metadata schema; `undefined` for a contract that declares none. */
  readonly metadata: Service.Metadata<Service.Contract<Key, S, M>>;
  /** Resolves the provider's client, by reference in its own host and over rpc in another. */
  readonly client: Effect.Effect<Service.Client<S>, ServiceNotAvailableError, Scope.Scope>;
}

/**
 * The providers of `contract` the {@link ServiceBroker} in context reaches, in every host, that
 * satisfy the contract's version and whose metadata passes `filter`. A provider declared with
 * `Service.provide` and each one declared with `Service.provideInstance` are listed alike.
 *
 * @example
 * ```ts
 * const [source] = yield* ServiceBroker.query(PriceSource, ({ assetClasses }) => assetClasses.includes('crypto'));
 * const prices = yield* (yield* source.client).history({ symbol: 'BTC', since });
 * ```
 */
export const query = <Key extends string, S extends Service.Shape, M extends Service.Wire | undefined>(
  contract: Service.Contract<Key, S, M>,
  filter?: (metadata: Service.Metadata<Service.Contract<Key, S, M>>, info: ServiceInfo) => boolean,
): Effect.Effect<readonly Handle<Key, S, M>[], never, ServiceBroker> =>
  Effect.gen(function* () {
    const broker = yield* ServiceBroker;
    const decode = contract.metadata ? Schema.decodeUnknownOption(contract.metadata) : undefined;
    return (yield* broker.services.get).flatMap((info): Handle<Key, S, M>[] => {
      const provides = info.key === contract.key || info.contract === contract.key;
      if (!provides || info.kind !== 'contract' || !Service.satisfies(info.version ?? '', contract.version)) {
        return [];
      }
      // A provider whose metadata the contract's schema rejects cannot be chosen by it, so it is not listed.
      const decoded = decode ? decode(info.metadata) : Option.some(undefined);
      if (Option.isNone(decoded)) {
        return [];
      }
      // The schema's own decoded type is what `Metadata` names; the option only erased it.
      const metadata = decoded.value as Service.Metadata<Service.Contract<Key, S, M>>;
      if (filter && !filter(metadata, info)) {
        return [];
      }
      const tag = info.key === contract.key ? contract : Service.instance(contract, info.id);
      return [{ info, metadata, client: broker.resolve(tag, {}) }];
    });
  });

/**
 * A broker that resolves every request under `context`, whatever context the request names.
 *
 * How a process is handed a broker: the resolution context is the process's own (its space, identity,
 * process), so code running in it cannot resolve another space's services by naming that space.
 */
export const bind = (broker: ServiceBroker, context: ResolutionContext): ServiceBroker =>
  make((tag, _requested) => broker.resolve(tag, context), { services: broker.services });

export const resolveAll = <const Tags extends readonly Context.Key<any, any>[]>(
  tags: Tags,
  context: ResolutionContext,
): Effect.Effect<Context.Context<Tags[number]>, ServiceNotAvailableError, Scope.Scope | ServiceBroker> =>
  Effect.gen(function* () {
    const services = yield* Effect.forEach(tags, (tag) =>
      resolve(tag, context).pipe(Effect.map((service) => Context.make(tag, service))),
    );
    return Context.mergeAll(...services);
  });

/**
 * Provides context for service resolution.
 */
export interface ResolutionContext {
  /**
   * Under which identity the process is running.
   */
  readonly identity?: string;

  /**
   * Under which space the process is running.
   */
  readonly space?: SpaceId;

  /**
   * URI of the conversation feed the process is running in. Today always an EID;
   * narrow with `EID.parse` at the point of use.
   */
  readonly conversation?: URI.URI;

  /**
   * Under which process the process is running.
   */
  readonly process?: Process.ID;
}

export const succeed = <I, S>(
  tag: Context.Key<I, S>,
  getService: (context: ResolutionContext) => Effect.Effect<S, ServiceNotAvailableError, Scope.Scope>,
): ServiceBroker => {
  return make((tag1, context) => {
    if (tag1.key !== tag.key) {
      return Effect.fail(new ServiceNotAvailableError(`Service not available: ${String(tag.key ?? tag)}`));
    }
    const service = getService(context);
    return service as any;
  });
};

/**
 * Create a ServiceBroker from a custom resolution function.
 */
export const make = (
  resolveFn: <I, S>(
    tag: Context.Key<I, S>,
    context: ResolutionContext,
  ) => Effect.Effect<S, ServiceNotAvailableError, Scope.Scope>,
  options?: { readonly services?: Services },
): ServiceBroker => ({
  [ServiceBrokerTypeId]: ServiceBrokerTypeId,
  resolve: resolveFn,
  services: options?.services ?? noServices,
});

/**
 * Create a ServiceBroker backed by a static Context.
 * Tags present in the context are resolved; missing tags fail with ServiceNotAvailableError.
 */
export const fromContext = <Services>(ctx: Context.Context<Services>): ServiceBroker =>
  make((tag, context) =>
    Effect.gen(function* () {
      const service = Context.getOption(ctx, tag);
      if (Option.isNone(service)) {
        return yield* Effect.fail(new ServiceNotAvailableError(String(tag.key ?? tag)));
      }
      return service.value;
    }),
  );

/**
 * Create a ServiceBroker that resolves tags from the current Effect context.
 * Only the specified tags are available; requests for other tags fail.
 */
export const fromRequirements = <const Tags extends readonly Context.Key<any, any>[]>(
  ...tags: Tags
): Effect.Effect<ServiceBroker, never, Context.Service.Identifier<Tags[number]>> =>
  // v4's `contextWith` takes an effect-returning function; the plain-value form is gone.
  Effect.contextWith((parentCtx: Context.Context<any>) => {
    const available = new Set(tags.map((tag) => tag.key));
    return Effect.succeed(
      make((tag, context) =>
        Effect.gen(function* () {
          if (!available.has(tag.key)) {
            return yield* Effect.fail(new ServiceNotAvailableError(String(tag.key ?? tag)));
          }
          const service = Context.getOption(parentCtx, tag);
          if (Option.isNone(service)) {
            return yield* Effect.fail(new ServiceNotAvailableError(String(tag.key ?? tag)));
          }
          return service.value;
        }),
      ),
    );
  });

/**
 * Like {@link fromRequirements} but returns a Layer that provides ServiceBroker.
 */
export const layerRequirements = <const Tags extends readonly Context.Key<any, any>[]>(
  ...tags: Tags
): Layer.Layer<ServiceBroker, never, Context.Service.Identifier<Tags[number]>> =>
  Layer.effect(ServiceBroker, fromRequirements(...tags));

/**
 * Build a {@link Layer} that materialises the requested services by calling
 * {@link resolveAll} against the {@link ServiceBroker} currently in context.
 *
 * The returned layer manages its own {@link Scope.Scope} and requires only a
 * {@link ServiceBroker} (typically supplied by the process-manager runtime).
 *
 * @example
 * ```ts
 * processManagerRuntime.runPromise(
 *   myEffect.pipe(Effect.provide(ServiceBroker.provide({ space }, Database.Service))),
 * );
 * ```
 */
export const provide = <const Tags extends readonly Context.Key<any, any>[]>(
  context: ResolutionContext,
  ...tags: Tags
): Layer.Layer<Context.Service.Identifier<Tags[number]>, ServiceNotAvailableError, ServiceBroker> =>
  Layer.effectContext(resolveAll(tags, context));

/**
 * Compose multiple resolvers left to right. Earlier resolvers take precedence:
 * the first resolver that can satisfy a tag wins.
 */
export const compose = (...resolvers: readonly ServiceBroker[]): ServiceBroker =>
  make(
    (tag, context) =>
      Effect.gen(function* () {
        for (const resolver of resolvers) {
          const single = yield* resolver.resolve(tag, context).pipe(Effect.result);
          if (Result.isSuccess(single)) {
            return single.success;
          }
        }

        return yield* Effect.fail(new ServiceNotAvailableError(String(tag.key ?? tag)));
      }),
    { services: concatServices(resolvers.map((resolver) => resolver.services)) },
  );

/**
 * An empty resolver that fails for any requested service.
 */
export const empty: ServiceBroker = make((tag, context) => {
  return Effect.fail(new ServiceNotAvailableError(String(tag.key ?? tag)));
});

export { ServiceNotAvailableError } from './errors.ts';
