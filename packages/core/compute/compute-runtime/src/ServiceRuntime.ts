//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';
import * as Stream from 'effect/Stream';
import * as SubscriptionRef from 'effect/SubscriptionRef';

import * as Service from '@dxos/compute/Service';
import * as ServiceResolver from '@dxos/compute/ServiceResolver';
import { RpcRouter } from '@dxos/rpc';

import * as LayerStack from './LayerStack.ts';
import * as ServiceLink from './ServiceLink.ts';

//
// Catalog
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

/** One provider of a host, as a catalog lists it to a consumer in the same host or another. */
export const ServiceInfo = Schema.Struct({
  id: Schema.String,
  key: Schema.String,
  host: Schema.String,
  lifecycle: Schema.String,
  /** A contract is reachable over rpc; a plain tag only by reference, in its own host. */
  kind: Schema.Literals(['contract', 'tag']),
  version: Schema.optional(Schema.String),
  methods: Schema.Array(Schema.String),
  properties: Schema.Array(Schema.String),
  events: Schema.Array(Schema.String),
  requires: Schema.Array(Requirement),
  /** Whether the host has built it, which it does on first resolution. */
  built: Schema.Boolean,
  /** Calls to its contract methods, by reference or over rpc. */
  calls: Schema.Number,
});
export type ServiceInfo = Schema.Schema.Type<typeof ServiceInfo>;

/** Every host serves its catalog, so a consumer can see what another host offers before binding to it. */
export const Catalog = Service.make('org.dxos.compute.catalog', {
  version: '0.1.0',
  methods: {},
  properties: { services: Schema.Array(ServiceInfo) },
  events: {},
});

type CatalogClient = Context.Service.Shape<typeof Catalog>;

//
// Upstream
//

/** Another host, reached over a link: its catalog, and a resolver of the contracts it serves. */
export interface Upstream {
  readonly hostId: string;
  readonly catalog: CatalogClient;
  /** Resolves a contract the other host serves to an rpc stub; anything else is not available. */
  readonly resolver: ServiceResolver.ServiceResolver;
}

/**
 * Connects to the host serving the other end of `link`. Each contract gets its own rpc client the
 * first time it is resolved, which lives until the scope closes.
 */
export const connect = (
  link: ServiceLink.Link,
  options: { readonly hostId: string },
): Effect.Effect<Upstream, never, Scope.Scope> =>
  Effect.gen(function* () {
    const scope = yield* Effect.scope;
    const catalogCall = yield* ServiceLink.call(Catalog.group, link.open());
    const catalog = Service.toStub(Catalog, catalogCall);
    // Keyed like a context so a lookup returns the type the requested tag names.
    const stubs = new Map<string, unknown>();
    const cached = <I, S>(tag: Context.Key<I, S>) => Context.getOption(Context.makeUnsafe<unknown>(stubs), tag);

    const resolver = ServiceResolver.make((tag) =>
      Effect.gen(function* () {
        const notAvailable = new ServiceResolver.ServiceNotAvailableError(tag.key);
        const existing = cached(tag);
        if (Option.isSome(existing)) {
          return existing.value;
        }
        if (!Service.isContract(tag)) {
          return yield* Effect.fail(notAvailable);
        }
        // A stub for a contract the other host lacks would bind and then fail on every call.
        const services = yield* catalog.services.get.pipe(Effect.orElseSucceed(() => []));
        if (!services.some((service) => service.key === tag.key && service.kind === 'contract')) {
          return yield* Effect.fail(notAvailable);
        }
        // Built in the connection's scope, not the resolution's: a slice keeps the stub after its resolver returns.
        const call = yield* ServiceLink.call(tag.group, link.open()).pipe(Scope.provide(scope));
        stubs.set(tag.key, Service.toStubMembers(tag, call));
        return yield* Effect.fromOption(cached(tag)).pipe(Effect.mapError(() => notAvailable));
      }),
    );

    return { hostId: options.hostId, catalog, resolver };
  });

//
// Runtime
//

export type Route = 'auto' | 'local' | 'remote';

export type ServiceRuntimeOptions = {
  /** Names the host to its providers and in its catalog. */
  readonly hostId: string;
  readonly providers: readonly Service.AnyProvider[];
  /** What only this host has, for its providers to require. */
  readonly features?: readonly Service.Feature[];
  /** Host features as one context, e.g. built from the layers an embedder already has. */
  readonly host?: Context.Context<never>;
  /** The host this one binds to for a contract none of its own providers supply. */
  readonly upstream?: Upstream;
};

/**
 * Instantiates and runs a host's services: a {@link LayerStack} over its providers, bound upstream
 * for what it lacks, served over rpc to any host that connects, with a catalog of both.
 *
 * Its {@link resolver} is the host's gateway: everything is reached through it — the system's
 * services (a process manager, the database), the host's own providers by reference, and the
 * contracts of the upstream host by rpc. The resolver is itself a feature of the host, so a
 * provider that resolves on behalf of others (e.g. a process manager) requires it like any other.
 */
export class ServiceRuntime {
  readonly #hostId: string;
  readonly #providers: Service.AnyProvider[];
  readonly #featureKeys: Set<string>;
  readonly #upstream: Upstream | undefined;
  readonly #stack: LayerStack.LayerStack;
  readonly #scope = Effect.runSync(Scope.make());
  readonly #calls = new Map<string, number>();
  readonly #catalog = Effect.runSync(SubscriptionRef.make<readonly ServiceInfo[]>([]));
  readonly #listeners = new Set<() => void>();
  #upstreamKeys = new Set<string>();
  #upstreamFiber: Fiber.Fiber<void> | undefined;

  readonly #localResolver: ServiceResolver.ServiceResolver;
  readonly #resolver: ServiceResolver.ServiceResolver;

  constructor(options: ServiceRuntimeOptions) {
    this.#hostId = options.hostId;
    this.#upstream = options.upstream;
    this.#providers = options.providers.map((provider) => this.#instrument(provider));
    const features = options.features ?? [];
    const host = options.host ?? Context.empty();
    this.#featureKeys = new Set([
      ServiceResolver.ServiceResolver.key,
      ...features.map((feature) => feature.key),
      ...host.mapUnsafe.keys(),
    ]);

    const gateway = ServiceResolver.make((tag, context) => this.#localResolver.resolve(tag, context));
    const composed = options.upstream ? ServiceResolver.compose(gateway, options.upstream.resolver) : gateway;
    this.#resolver = ServiceResolver.make((tag, context) =>
      composed.resolve(tag, context).pipe(Effect.ensuring(Effect.sync(() => this.#publish()))),
    );

    const services = features.reduce(
      (context, feature) => Context.merge(context, feature.context),
      Context.merge(host, Context.make(ServiceResolver.ServiceResolver, this.#resolver)),
    );
    this.#stack = new LayerStack.LayerStack({
      hostId: options.hostId,
      layers: this.#providers,
      services,
      upstream: options.upstream?.resolver,
    });
    const stackResolver = this.#stack.getServiceResolver();
    this.#localResolver = ServiceResolver.make((tag, context) =>
      stackResolver.resolve(tag, context).pipe(Effect.ensuring(Effect.sync(() => this.#publish()))),
    );

    if (options.upstream) {
      this.#upstreamFiber = Effect.runFork(
        options.upstream.catalog.services.changes.pipe(
          Stream.runForEach((services) =>
            Effect.sync(() => {
              this.#upstreamKeys = new Set(services.filter((s) => s.kind === 'contract').map((s) => s.key));
              this.#publish();
            }),
          ),
          Effect.ignore,
        ),
      );
    }
    this.#publish();
  }

  get hostId(): string {
    return this.#hostId;
  }

  get upstream(): Upstream | undefined {
    return this.#upstream;
  }

  /** The gateway: this host's services first, then the upstream host's contracts. */
  get resolver(): ServiceResolver.ServiceResolver {
    return this.#resolver;
  }

  /** The gateway narrowed to one side of the mesh. */
  route(route: Route): ServiceResolver.ServiceResolver {
    switch (route) {
      case 'auto':
        return this.#resolver;
      case 'local':
        return this.#localResolver;
      case 'remote':
        return this.#upstream?.resolver ?? ServiceResolver.empty;
    }
  }

  /** The host's providers as they stand now. */
  catalog(): readonly ServiceInfo[] {
    return Effect.runSync(SubscriptionRef.get(this.#catalog));
  }

  /** Called whenever the {@link catalog} changes. */
  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /**
   * Serves the host's catalog and every application contract it provides to the host at the other
   * end of `link`, until the scope closes.
   */
  serve(link: ServiceLink.Link): Effect.Effect<void, never, Scope.Scope> {
    return Effect.gen({ self: this }, function* () {
      const scope = yield* Effect.scope;
      const router = yield* RpcRouter.make;
      yield* this.#serveContract(router, Catalog, {
        services: {
          get: SubscriptionRef.get(this.#catalog),
          changes: SubscriptionRef.changes(this.#catalog),
        },
      });
      for (const provider of this.#providers) {
        const tag = provider.tag;
        if (!Service.isContract(tag) || provider.lifecycle !== 'application') {
          continue;
        }
        // Built in the runtime's scope, so the served instance outlives this call; one that cannot be built is not served.
        const implementation = yield* this.#localResolver
          .resolve(tag, {})
          .pipe(Scope.provide(this.#scope), Effect.option);
        if (Option.isSome(implementation)) {
          yield* this.#serveContract(router, tag, implementation.value);
        }
      }
      link.onServe((port) => {
        Effect.runFork(ServiceLink.serve(router, port).pipe(Scope.provide(scope)));
      });
    });
  }

  destroy(): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      if (this.#upstreamFiber) {
        yield* Fiber.interrupt(this.#upstreamFiber);
      }
      yield* this.#stack.destroy();
      yield* Scope.close(this.#scope, Exit.void);
    });
  }

  #serveContract(
    router: RpcRouter.Service,
    contract: Service.AnyContract,
    implementation: Record<string, unknown>,
  ): Effect.Effect<void, never, Scope.Scope> {
    const handlers = Service.toHandlers(contract, implementation);
    return router
      .serve(Service.prefix(contract.key), contract.group, { disableTracing: true, disableFatalDefects: true })
      .pipe(
        // The group's handler types are keyed by rpc tag, which a contract only knows at run time.
        Effect.provide(contract.group.toLayer(Effect.succeed(handlers as never))),
      );
  }

  /** Counts the calls to a contract provider's methods; the service is still handed out by reference. */
  #instrument(provider: Service.AnyProvider): Service.AnyProvider {
    const tag = provider.tag;
    if (!Service.isContract(tag) || Object.keys(tag.shape.methods).length === 0) {
      return provider;
    }
    const count = () => {
      this.#calls.set(provider.id, (this.#calls.get(provider.id) ?? 0) + 1);
      this.#publish();
    };
    return {
      ...provider,
      make: (context) =>
        Layer.effectContext(
          Effect.gen(function* () {
            const built = Context.getOption(yield* Effect.context<unknown>(), tag);
            const implementation = Option.getOrUndefined(built);
            const counted: Record<string, unknown> = { ...asRecord(implementation) };
            for (const name of Object.keys(tag.shape.methods)) {
              const fn = counted[name];
              if (typeof fn === 'function') {
                counted[name] = (payload: unknown) => {
                  count();
                  return Reflect.apply(fn, implementation, [payload]);
                };
              }
            }
            return Context.make(tag, counted);
          }),
        ).pipe(Layer.provide(provider.make(context))),
    };
  }

  #publish(): void {
    const services = describe({
      hostId: this.#hostId,
      providers: this.#providers,
      built: this.#stack?.materialized() ?? [],
      hostKeys: this.#featureKeys,
      upstreamKeys: this.#upstreamKeys,
      calls: this.#calls,
    });
    Effect.runSync(SubscriptionRef.set(this.#catalog, services));
    this.#listeners.forEach((listener) => listener());
  }
}

export type DescribeOptions = {
  readonly hostId: string;
  readonly providers: readonly Service.AnyProvider[];
  /** The providers the host has built so far. */
  readonly built: readonly Service.AnyProvider[];
  /** Keys the host itself supplies, outside its providers. */
  readonly hostKeys: ReadonlySet<string>;
  /** Contract keys an upstream host serves. */
  readonly upstreamKeys?: ReadonlySet<string>;
  readonly calls?: ReadonlyMap<string, number>;
};

/**
 * The catalog of a host's providers. Each requirement is bound in the order a stack binds it: a
 * provider of the same host, then the host itself, then upstream.
 */
export const describe = ({
  hostId,
  providers,
  built,
  hostKeys,
  upstreamKeys = new Set(),
  calls = new Map(),
}: DescribeOptions): ServiceInfo[] => {
  const builtIds = new Set(built.map((provider) => provider.id));
  const bindingOf = (key: string): Binding =>
    providers.some((provider) => provider.tag.key === key)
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
      methods: contract ? Object.keys(contract.shape.methods) : [],
      properties: contract ? Object.keys(contract.shape.properties) : [],
      events: contract ? Object.keys(contract.shape.events) : [],
      requires: provider.requires.map((required) => ({ key: required.key, binding: bindingOf(required.key) })),
      built: builtIds.has(provider.id),
      calls: calls.get(provider.id) ?? 0,
    };
  });
};

/**
 * The {@link Catalog} of a bare {@link LayerStack}, for a host that runs one without a
 * {@link ServiceRuntime}; it follows the stack as providers are added and built.
 */
export const stackCatalog = (
  stack: LayerStack.LayerStack,
  options: { readonly hostId: string },
): Effect.Effect<CatalogClient, never, Scope.Scope> =>
  Effect.gen(function* () {
    const read = () =>
      describe({
        hostId: options.hostId,
        providers: stack.providers(),
        built: stack.materialized(),
        hostKeys: stack.ambientKeys(),
      });
    const ref = yield* SubscriptionRef.make<readonly ServiceInfo[]>(read());
    const unsubscribe = stack.subscribe(() => Effect.runSync(SubscriptionRef.set(ref, read())));
    yield* Effect.addFinalizer(() => Effect.sync(unsubscribe));
    return { services: { get: SubscriptionRef.get(ref), changes: SubscriptionRef.changes(ref) } };
  });

/** A {@link ServiceRuntime} that is destroyed when the scope closes. */
export const make = (options: ServiceRuntimeOptions): Effect.Effect<ServiceRuntime, never, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.sync(() => new ServiceRuntime(options)),
    (runtime) => runtime.destroy(),
  );

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};
