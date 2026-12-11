//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Context from 'effect/Context';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Effectable from 'effect/Effectable';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Result from 'effect/Result';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';
import * as Stream from 'effect/Stream';

import type { Filter } from '@dxos/echo';
import { filterMatchValue } from '@dxos/echo/internal';
import type { SpaceId, URI } from '@dxos/keys';

import { ServiceNotAvailableError } from './errors.ts';
import * as Process from './Process.ts';
import * as Service from './Service.ts';
import * as ServiceRegistry from './ServiceRegistry.ts';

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

  /**
   * The listings matching `request`: what {@link services} lists, and what any catalog behind the broker (a
   * {@link ServiceRegistry.ServiceRegistry}) answers. A source that cannot answer is reported in `errors`.
   */
  search(request: SearchRequest, context: ResolutionContext): Effect.Effect<SearchResult>;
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

/** What to look for; every field narrows the answer. */
export type SearchRequest = ServiceRegistry.SearchRequest & {
  /** Over each listing's metadata, as {@link query} filters it. */
  readonly filter?: Filter.Any;
};

/** A source of listings that could not answer a search: a registry by its id, or a broker's own `services`. */
export const SearchError = Schema.Struct({
  registry: Schema.String,
  message: Schema.String,
});
export type SearchError = Schema.Schema.Type<typeof SearchError>;

/** The listings a search found, each source's in order, and the sources that failed. */
export const SearchResult = Schema.Struct({
  services: Schema.Array(ServiceInfo),
  errors: Schema.Array(SearchError),
});
export type SearchResult = Schema.Schema.Type<typeof SearchResult>;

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

/** The providers of `contract` a broker lists, in every host, that satisfy the contract's version. */
const providersOf = (broker: ServiceBroker, contract: Service.AnyContract): Effect.Effect<readonly ServiceInfo[]> =>
  Effect.map(broker.services.get, (services) =>
    services.filter(
      (info) =>
        (info.key === contract.key || info.contract === contract.key) &&
        info.kind === 'contract' &&
        Service.satisfies(info.version ?? '', contract.version),
    ),
  );

/** The tag a listed provider of `contract` resolves by: the contract's own, or its instance's. */
const tagOf = <C extends Service.AnyTag & Service.AnyContract>(contract: C, info: ServiceInfo): Service.AnyTag =>
  info.key === contract.key ? contract : Service.instance(contract, info.id);

/**
 * Resolves `tag` through the {@link ServiceBroker} in context. A contract with several providers
 * resolves to the first one listed, the broker's own host before another; `query` chooses among them.
 */
export const resolve = <Tag extends Context.Key<any, any>>(
  tag: Tag,
  context: ResolutionContext,
): Effect.Effect<Context.Service.Shape<Tag>, ServiceNotAvailableError, Scope.Scope | ServiceBroker> =>
  ServiceBroker.use((broker) =>
    broker.resolve(tag, context).pipe(
      Effect.catch((error) =>
        Effect.gen(function* () {
          if (!Service.isContract(tag)) {
            return yield* Effect.fail(error);
          }
          const [first] = yield* providersOf(broker, tag);
          return first ? yield* broker.resolve(tagOf(tag, first), context) : yield* Effect.fail(error);
        }),
      ),
    ),
  );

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

/**
 * Every service the {@link ServiceBroker} in context lists, in every host it reaches: where code that knows no key
 * starts, before it {@link query}s one by its key.
 */
export const list: Effect.Effect<readonly ServiceInfo[], never, ServiceBroker> = ServiceBroker.use(
  (broker) => broker.services.get,
);

/**
 * The listings the {@link ServiceBroker} in context finds for `request`, in its own hosts and in every registry it
 * fans out to: where code that knows only what it wants starts, before it {@link query}s one of the keys found. The
 * limit holds per source, so each registry answers with its own best matches.
 *
 * @example
 * ```ts
 * const found = yield* ServiceBroker.search({ text: 'weather forecast', limit: 5 });
 * const [forecast] = yield* ServiceBroker.query(found.services[0].key);
 * ```
 */
export const search = (request: SearchRequest): Effect.Effect<SearchResult, never, ServiceBroker> =>
  ServiceBroker.use((broker) => broker.search(request, {}));

/** The listing's metadata as a record, as a filter reads it; empty when it states none. */
const metadataOf = (info: ServiceInfo): Readonly<Record<string, unknown>> =>
  isRecord(info.metadata) ? info.metadata : {};

const stringField = (record: Readonly<Record<string, unknown>>, field: string): string | undefined => {
  const value = record[field];
  return typeof value === 'string' ? value : undefined;
};

/** Whether a listing answers `request`: its key, its words over key and metadata title and description, its filter. */
const matchesRequest = (info: ServiceInfo, request: SearchRequest): boolean => {
  const metadata = metadataOf(info);
  return (
    info.kind === 'contract' &&
    (request.key === undefined || info.key === request.key || info.contract === request.key) &&
    ServiceRegistry.matches(request.text, [
      info.key,
      info.contract,
      stringField(metadata, 'title'),
      stringField(metadata, 'description'),
    ]) &&
    (request.filter === undefined || filterMatchValue(request.filter.ast, metadata))
  );
};

/** The default search of a broker: what it lists, narrowed by the request. */
const searchServices =
  (services: Services) =>
  (request: SearchRequest): Effect.Effect<SearchResult> =>
    Effect.map(services.get, (listed) => ({
      services: listed.filter((info) => matchesRequest(info, request)).slice(0, ServiceRegistry.limitOf(request)),
      errors: [],
    }));

/** The answers of several sources as one, in order. */
const concatResults = (results: readonly SearchResult[]): SearchResult => ({
  services: results.flatMap((result) => result.services),
  errors: results.flatMap((result) => result.errors),
});

const describeError = (error: unknown): string => {
  if (!(error instanceof Error)) {
    return String(error);
  }
  return error.cause instanceof Error && error.cause.message !== error.message
    ? `${error.message} ${error.cause.message}`
    : error.message;
};

class InstanceImpl<C extends Service.AnyTag & Service.AnyContract>
  extends Effectable.Class<Context.Service.Shape<C>, ServiceNotAvailableError, Scope.Scope>
  implements Service.Instance<C>
{
  readonly #client: Effect.Effect<Context.Service.Shape<C>, ServiceNotAvailableError, Scope.Scope>;

  constructor(
    readonly contract: C,
    readonly info: ServiceInfo,
    readonly metadata: Service.Metadata<C>,
    client: Effect.Effect<Context.Service.Shape<C>, ServiceNotAvailableError, Scope.Scope>,
  ) {
    super();
    this.#client = client;
  }

  get id(): string {
    return this.info.id;
  }

  get host(): string {
    return this.info.host;
  }

  asEffect() {
    return this.#client;
  }
}

/** A filter over some of a contract's metadata fields, as `Filter.props` types one from the fields it names. */
export type MetadataFilter<C> = Filter.Filter<{
  readonly [K in keyof Service.Metadata<C>]?: Service.Metadata<C>[K] | undefined;
}>;

/**
 * The providers the {@link ServiceBroker} in context reaches, in every host, whose metadata matches `filter`. The
 * filter is data, so a broker can forward it to another host.
 *
 * Given a contract, the providers that satisfy its version, typed by it. Given a contract's key, every provider of
 * that key, each with a {@link Service.Dynamic} contract rebuilt from its listing: code that discovers services at
 * run time calls them by method name with plain values.
 *
 * @example
 * ```ts
 * const [source] = yield* ServiceBroker.query(PriceSource, Filter.props({ assetClasses: Filter.contains('crypto') }));
 * const client = yield* source;
 * const prices = yield* client.history({ symbol: 'BTC', since });
 * ```
 */
export const query: {
  <C extends Service.AnyTag & Service.AnyContract>(
    contract: C,
    filter?: MetadataFilter<C>,
  ): Effect.Effect<readonly Service.Instance<C>[], never, ServiceBroker>;
  (key: string, filter?: Filter.Any): Effect.Effect<readonly Service.Instance<Service.Dynamic>[], never, ServiceBroker>;
} = (
  target: (Service.AnyTag & Service.AnyContract) | string,
  filter?: Filter.Any,
  // Each overload's instances are typed by its own contract, which one implementation can only return untyped.
): Effect.Effect<readonly Service.Instance<any>[], never, ServiceBroker> =>
  typeof target === 'string' ? queryKey(target, filter) : queryContract(target, filter);

const queryContract = <C extends Service.AnyTag & Service.AnyContract>(
  contract: C,
  filter?: MetadataFilter<C>,
): Effect.Effect<readonly Service.Instance<C>[], never, ServiceBroker> =>
  Effect.gen(function* () {
    const broker = yield* ServiceBroker;
    const decode = contract.metadata ? Schema.decodeUnknownOption(contract.metadata) : undefined;
    return (yield* providersOf(broker, contract)).flatMap((info): Service.Instance<C>[] => {
      // A provider whose metadata the contract's schema rejects cannot be chosen by it, so it is not listed.
      const decoded = decode ? decode(info.metadata) : Option.some(undefined);
      if (Option.isNone(decoded) || (filter && !filterMatchValue(filter.ast, decoded.value))) {
        return [];
      }
      // The schema's own decoded type is what `Metadata` names; the option only erased it.
      const metadata = decoded.value as Service.Metadata<C>;
      return [new InstanceImpl(contract, info, metadata, broker.resolve(tagOf(contract, info), {}))];
    });
  });

const queryKey = (
  key: string,
  filter?: Filter.Any,
): Effect.Effect<readonly Service.Instance<Service.Dynamic>[], never, ServiceBroker> =>
  Effect.gen(function* () {
    const broker = yield* ServiceBroker;
    const byKey = (info: ServiceInfo) => (info.key === key || info.contract === key) && info.kind === 'contract';
    const listed = (yield* broker.services.get).filter(byKey);
    // A registry's listing is never in `services`, only in what a search answers.
    const services = listed.length > 0 ? listed : (yield* broker.search({ key }, {})).services.filter(byKey);
    return services.flatMap((info): Service.Instance<Service.Dynamic>[] => {
      // Matched as listed: with no contract in hand there is no schema to decode the metadata by.
      const metadata = metadataOf(info);
      if (filter && !filterMatchValue(filter.ast, metadata)) {
        return [];
      }
      // Keyed as listed, so an instance resolves under its own key and a sole provider under the contract's.
      const contract = Service.dynamic({ key: info.key, version: info.version, methods: info.methods });
      return [new InstanceImpl(contract, info, metadata, broker.resolve(contract, {}))];
    });
  });

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A broker that resolves every request under `context`, whatever context the request names.
 *
 * How a process is handed a broker: the resolution context is the process's own (its space, identity,
 * process), so code running in it cannot resolve another space's services by naming that space.
 */
export const bind = (broker: ServiceBroker, context: ResolutionContext): ServiceBroker =>
  make((tag, _requested) => broker.resolve(tag, context), {
    services: broker.services,
    search: (request, _requested) => broker.search(request, context),
  });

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
  options?: {
    readonly services?: Services;
    /** Defaults to narrowing what `services` lists; a broker that reaches a registry answers from it too. */
    readonly search?: ServiceBroker['search'];
  },
): ServiceBroker => {
  const services = options?.services ?? noServices;
  return {
    [ServiceBrokerTypeId]: ServiceBrokerTypeId,
    resolve: resolveFn,
    services,
    search: options?.search ?? searchServices(services),
  };
};

/** `value` as the service `tag` names, found by its key; the tag's own type is what the caller asked for. */
const asService = <I, S>(tag: Context.Key<I, S>, value: unknown): Effect.Effect<S, ServiceNotAvailableError> =>
  Effect.fromOption(Context.getOption(Context.makeUnsafe<unknown>(new Map([[tag.key, value]])), tag)).pipe(
    Effect.mapError(() => new ServiceNotAvailableError(tag.key)),
  );

/** How long a search waits for one registry before reporting it as an error, so one slow catalog holds up no other. */
export const SEARCH_TIMEOUT: Duration.Input = '10 seconds';

export type FromRegistriesOptions = {
  /** How long a search waits for each registry; {@link SEARCH_TIMEOUT} when absent. */
  readonly searchTimeout?: Duration.Input;
};

/**
 * A broker over catalogs too large to list: its `services` lists nothing, its search asks every registry in parallel,
 * and it resolves a {@link Service.Dynamic} contract whose key a registry prefixes through that registry, under the
 * resolution context the request names (a registry may read the space's credentials). Given a function, the
 * registries are read on every request, so one contributed later is reached too.
 */
export const fromRegistries = (
  registries: readonly ServiceRegistry.ServiceRegistry[] | (() => readonly ServiceRegistry.ServiceRegistry[]),
  { searchTimeout = SEARCH_TIMEOUT }: FromRegistriesOptions = {},
): ServiceBroker => {
  const current = typeof registries === 'function' ? registries : () => registries;
  const ownerOf = (key: string) => current().find((registry) => ServiceRegistry.nameOf(registry.id, key) !== undefined);

  return make(
    (tag, context) =>
      Effect.gen(function* () {
        const registry = Service.isDynamic(tag) ? ownerOf(tag.key) : undefined;
        if (registry === undefined) {
          return yield* Effect.fail(new ServiceNotAvailableError(tag.key));
        }
        const listings = yield* registry
          .search({ key: tag.key, limit: 1 }, context)
          .pipe(
            Effect.mapError(
              (error) => new ServiceNotAvailableError(tag.key, { message: describeError(error), cause: error }),
            ),
          );
        const info = listings.find((listing) => listing.key === tag.key);
        if (info === undefined) {
          return yield* Effect.fail(
            new ServiceNotAvailableError(tag.key, { message: `${registry.name} lists nothing under ${tag.key}.` }),
          );
        }
        return yield* asService(tag, yield* registry.resolve(info, context));
      }),
    {
      search: ({ filter, ...request }, context) =>
        Effect.forEach(
          current(),
          (registry): Effect.Effect<SearchResult> =>
            registry.search(request, context).pipe(
              Effect.timeoutOrElse({
                duration: searchTimeout,
                orElse: () =>
                  Effect.fail(
                    new ServiceRegistry.ServiceRegistryError({
                      message: `${registry.name} did not answer within ${Duration.format(Duration.fromInputUnsafe(searchTimeout))}.`,
                    }),
                  ),
              }),
              Effect.map((listings) => ({
                services: filter ? listings.filter((info) => filterMatchValue(filter.ast, metadataOf(info))) : listings,
                errors: [],
              })),
              Effect.catchCause((cause) =>
                Effect.succeed({
                  services: [],
                  errors: [{ registry: registry.id, message: describeError(Cause.squash(cause)) }],
                }),
              ),
            ),
          { concurrency: 'unbounded' },
        ).pipe(Effect.map(concatResults)),
    },
  );
};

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
    {
      services: concatServices(resolvers.map((resolver) => resolver.services)),
      search: (request, context) =>
        Effect.forEach(resolvers, (resolver) => resolver.search(request, context), { concurrency: 'unbounded' }).pipe(
          Effect.map(concatResults),
        ),
    },
  );

/**
 * An empty resolver that fails for any requested service.
 */
export const empty: ServiceBroker = make((tag, context) => {
  return Effect.fail(new ServiceNotAvailableError(String(tag.key ?? tag)));
});

export { ServiceNotAvailableError } from './errors.ts';
