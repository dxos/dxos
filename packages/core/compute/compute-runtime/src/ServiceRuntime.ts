//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';
import * as Semaphore from 'effect/Semaphore';
import * as Stream from 'effect/Stream';
import * as SubscriptionRef from 'effect/SubscriptionRef';

import * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { RpcRouter } from '@dxos/rpc';

import * as LayerStack from './LayerStack.ts';
import * as ServiceLink from './ServiceLink.ts';

//
// Wire
//

/** How a host lists its services to another over rpc; a consumer reads it as the upstream broker's `services`. */
const ServicesWire = Service.make('org.dxos.compute.services', {
  version: '0.1.0',
  methods: {},
  properties: { services: Schema.Array(ServiceBroker.ServiceInfo) },
  events: {},
});

//
// Upstream
//

/** Another host, reached over a link. */
export interface Upstream {
  readonly hostId: string;
  /**
   * Resolves a contract the other host serves to an rpc stub; anything else is not available. Its
   * `services` are the other host's, read over rpc.
   */
  readonly broker: ServiceBroker.ServiceBroker;
}

/**
 * Connects to the host serving the other end of `link`. Each contract gets its own rpc client the
 * first time it is resolved, which lives until the scope closes.
 */
export const connect = Effect.fnUntraced(function* (
  link: ServiceLink.Link,
  options: {
    readonly hostId: string;
    /**
     * How long a first resolution waits on the other host before failing as not available.
     * @default 5 seconds
     */
    readonly timeout?: Duration.Input;
  },
): Effect.fn.Return<Upstream, never, Scope.Scope> {
  const timeout = options.timeout ?? Duration.seconds(5);
  // One first resolution at a time, so two callers of an uncached contract share one client.
  const lock = yield* Semaphore.make(1);
  const scope = yield* Effect.scope;
  const wire = Service.toStub(ServicesWire, yield* ServiceLink.call(ServicesWire.group, link.open()));
  // A broken or silent link lists nothing rather than failing the reader or holding it.
  const services: ServiceBroker.Services = {
    get: wire.services.get.pipe(
      Effect.timeoutOption(timeout),
      Effect.map(Option.getOrElse((): readonly ServiceBroker.ServiceInfo[] => [])),
      Effect.orElseSucceed(() => []),
    ),
    changes: wire.services.changes.pipe(Stream.catchCause(() => Stream.make([]))),
  };
  // Keyed like a context so a lookup returns the type the requested tag names.
  const stubs = new Map<string, unknown>();
  const cached = <I, S>(tag: Context.Key<I, S>) => Context.getOption(Context.makeUnsafe<unknown>(stubs), tag);

  const broker = ServiceBroker.make(
    (tag) =>
      Effect.gen(function* () {
        const notAvailable = new ServiceBroker.ServiceNotAvailableError(tag.key);
        const existing = cached(tag);
        if (Option.isSome(existing)) {
          return existing.value;
        }
        if (!Service.isContract(tag)) {
          return yield* Effect.fail(notAvailable);
        }
        return yield* Effect.gen(function* () {
          const raced = cached(tag);
          if (Option.isSome(raced)) {
            return raced.value;
          }
          // A stub for a contract the other host lacks would bind and then fail on every call.
          const listed = yield* services.get;
          // Listed is not served: the other host may list a contract it could not build, or one it built only for itself.
          if (!listed.some((service) => service.key === tag.key && service.served)) {
            return yield* Effect.fail(notAvailable);
          }
          // A child of the connection's scope, not the resolution's: a slice keeps the stub after its broker returns,
          // while a failed or timed-out attempt closes its own port at once.
          const attempt = yield* Scope.fork(scope);
          const call = yield* ServiceLink.call(tag.group, link.open()).pipe(
            Scope.provide(attempt),
            Effect.onExit((exit) => (Exit.isFailure(exit) ? Scope.close(attempt, exit) : Effect.void)),
          );
          stubs.set(tag.key, Service.toStubMembers(tag, call));
          return yield* Effect.fromOption(cached(tag)).pipe(Effect.mapError(() => notAvailable));
        }).pipe(
          lock.withPermits(1),
          // Around the lock too, so a caller queued behind a silent host waits no longer than `timeout`.
          Effect.timeoutOption(timeout),
          Effect.flatMap(Option.match({ onNone: () => Effect.fail(notAvailable), onSome: Effect.succeed })),
        );
      }),
    { services },
  );

  return { hostId: options.hostId, broker };
});

//
// Runtime
//

export type Route = 'auto' | 'local' | 'remote';

export type ServiceRuntimeOptions = {
  /** Names the host to its providers and in the services it lists. */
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
 * for what it lacks, and served over rpc to any host that connects.
 *
 * Its {@link broker} is the host's gateway: everything is reached through it — the system's
 * services (a process manager, the database), the host's own providers by reference, and the
 * contracts of the upstream host by rpc. Its `services` list both hosts' services. The broker is itself a feature of the host, so a
 * provider that resolves on behalf of others (e.g. a process manager) requires it like any other.
 */
export class ServiceRuntime {
  readonly #hostId: string;
  readonly #providers: Service.AnyProvider[];
  readonly #featureKeys: Set<string>;
  readonly #upstream: Upstream | undefined;
  readonly #stack: LayerStack.LayerStack;
  readonly #scope = Effect.runSync(Scope.make());
  readonly #served = new Set<Scope.Closeable>();
  /** Providers whose contracts {@link serve} registered for rpc. */
  readonly #servedCounts = new Map<Service.AnyProvider, number>();
  #destroyed = false;
  readonly #calls = new Map<Service.AnyProvider, number>();
  readonly #services = Effect.runSync(SubscriptionRef.make<readonly ServiceBroker.ServiceInfo[]>([]));
  #upstreamKeys = new Set<string>();
  #upstreamFiber: Fiber.Fiber<void> | undefined;

  readonly #localBroker: ServiceBroker.ServiceBroker;
  readonly #broker: ServiceBroker.ServiceBroker;

  constructor(options: ServiceRuntimeOptions) {
    this.#hostId = options.hostId;
    this.#upstream = options.upstream;
    this.#providers = options.providers.map((provider) => this.#instrument(provider));
    const features = options.features ?? [];
    const host = options.host ?? Context.empty();
    this.#featureKeys = new Set([
      ServiceBroker.ServiceBroker.key,
      ...features.map((feature) => feature.key),
      ...host.mapUnsafe.keys(),
    ]);

    const localServices: ServiceBroker.Services = {
      get: SubscriptionRef.get(this.#services),
      changes: SubscriptionRef.changes(this.#services),
    };
    const gateway = ServiceBroker.make((tag, context) => this.#resolveLocal(tag, context), {
      services: localServices,
    });
    const composed = options.upstream ? ServiceBroker.compose(gateway, options.upstream.broker) : gateway;
    this.#broker = ServiceBroker.make(
      (tag, context) => composed.resolve(tag, context).pipe(Effect.ensuring(Effect.sync(() => this.#publish()))),
      { services: composed.services, search: composed.search },
    );

    const services = features.reduce(
      (context, feature) => Context.merge(context, feature.context),
      Context.merge(host, Context.make(ServiceBroker.ServiceBroker, this.#broker)),
    );
    this.#stack = new LayerStack.LayerStack({
      hostId: options.hostId,
      layers: this.#providers,
      services,
      upstream: options.upstream?.broker,
    });
    const stackBroker = this.#stack.getServiceBroker();
    this.#localBroker = ServiceBroker.make(
      (tag, context) => stackBroker.resolve(tag, context).pipe(Effect.ensuring(Effect.sync(() => this.#publish()))),
      { services: localServices },
    );

    if (options.upstream) {
      this.#upstreamFiber = Effect.runFork(
        options.upstream.broker.services.changes.pipe(
          Stream.runForEach((services) =>
            Effect.sync(() => {
              // Only a served contract binds upstream, so only that one reads as remote.
              this.#upstreamKeys = new Set(services.filter((service) => service.served).map((service) => service.key));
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
  get broker(): ServiceBroker.ServiceBroker {
    return this.#broker;
  }

  /** The gateway narrowed to one side of the mesh. */
  route(route: Route): ServiceBroker.ServiceBroker {
    switch (route) {
      case 'auto':
        return this.#broker;
      case 'local':
        return this.#localBroker;
      case 'remote':
        return this.#upstream?.broker ?? ServiceBroker.empty;
    }
  }

  /**
   * Serves the list of the host's services and every application contract it provides to the host
   * at the other end of `link`, until the scope closes.
   */
  serve(link: ServiceLink.Link): Effect.Effect<void, never, Scope.Scope> {
    return Effect.gen({ self: this }, function* () {
      const router = yield* RpcRouter.make;
      yield* this.#serveContract(router, ServicesWire, {
        services: { get: SubscriptionRef.get(this.#services), changes: SubscriptionRef.changes(this.#services) },
      });
      const registered: Service.AnyProvider[] = [];
      for (const provider of this.#providers) {
        const tag = provider.tag;
        if (!Service.isContract(tag) || provider.lifecycle !== 'application') {
          continue;
        }
        // Built in the runtime's scope, so the served instance outlives this call; one that cannot be built is not served.
        const implementation = yield* this.#localBroker
          .resolve(tag, {})
          .pipe(Scope.provide(this.#scope), Effect.option);
        if (Option.isSome(implementation)) {
          yield* this.#serveContract(router, tag, implementation.value);
          registered.push(provider);
        }
      }
      // Served while any serve() call that registered it is open.
      registered.forEach((provider) => this.#servedCounts.set(provider, (this.#servedCounts.get(provider) ?? 0) + 1));
      this.#publish();
      // Each port is served in a scope of its own. This call's ports close with the caller's scope, and the runtime's
      // all close on destroy; a port arriving after either is refused, so no call reaches a torn-down implementation.
      const ports = new Set<Scope.Closeable>();
      let open = true;
      link.onServe((port) => {
        if (!open || this.#destroyed) {
          port.close();
          return;
        }
        const portScope = Effect.runSync(Scope.make());
        ports.add(portScope);
        this.#served.add(portScope);
        Effect.runFork(ServiceLink.serve(router, port).pipe(Scope.provide(portScope)));
      });
      yield* Effect.addFinalizer(() =>
        Effect.suspend(() => {
          open = false;
          for (const provider of registered) {
            const count = (this.#servedCounts.get(provider) ?? 0) - 1;
            if (count > 0) {
              this.#servedCounts.set(provider, count);
            } else {
              this.#servedCounts.delete(provider);
            }
          }
          this.#publish();
          const scopes = [...ports];
          ports.clear();
          scopes.forEach((portScope) => this.#served.delete(portScope));
          return closeAll(scopes);
        }),
      );
    });
  }

  /**
   * Resolves `tag` among this host's providers. A {@link Service.Dynamic} contract resolves through the provider of its
   * key, whose own contract decodes and encodes the JSON it is called with.
   */
  #resolveLocal<I, S>(
    requested: Context.Key<I, S>,
    context: ServiceBroker.ResolutionContext,
  ): Effect.Effect<S, ServiceBroker.ServiceNotAvailableError, Scope.Scope> {
    const tag = requested;
    if (!Service.isDynamic(tag)) {
      return this.#localBroker.resolve(tag, context);
    }
    const dynamic = tag;
    const provided = this.#providers.map((provider) => provider.tag).find((candidate) => candidate.key === tag.key);
    if (provided === undefined || !Service.isContract(provided)) {
      return Effect.fail(new ServiceBroker.ServiceNotAvailableError(tag.key));
    }
    return this.#localBroker.resolve(provided, context).pipe(
      Effect.map((implementation) => Service.toDynamicClient(dynamic, provided, implementation)),
      // Looked up by the requested tag, so the client comes back as the type that tag names.
      Effect.flatMap((client) =>
        Effect.fromOption(Context.getOption(Context.makeUnsafe<unknown>(new Map([[tag.key, client]])), requested)).pipe(
          Effect.mapError(() => new ServiceBroker.ServiceNotAvailableError(tag.key)),
        ),
      ),
    );
  }

  #closeServed(): Effect.Effect<void> {
    return Effect.suspend(() => {
      const scopes = [...this.#served];
      this.#served.clear();
      return closeAll(scopes);
    });
  }

  destroy(): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      this.#destroyed = true;
      this.#servedCounts.clear();
      this.#publish();
      yield* this.#closeServed();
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
    // Keyed by the instrumented provider, the one `describe` sees: two providers of one tag share the default id.
    const count = () => {
      this.#calls.set(instrumented, (this.#calls.get(instrumented) ?? 0) + 1);
      this.#publish();
    };
    const instrumented: Service.AnyProvider = {
      ...provider,
      make: (context) =>
        Layer.effectContext(
          Effect.gen(function* () {
            const built = Context.getOption(yield* Effect.context<unknown>(), tag);
            const implementation = Option.getOrUndefined(built);
            if (typeof implementation !== 'object' || implementation === null) {
              return Context.make(tag, implementation);
            }
            // Over the implementation's own prototype chain, so a class instance keeps its methods and accessors.
            const counted: Record<string, unknown> = Object.create(implementation);
            for (const name of Object.keys(tag.shape.methods)) {
              const fn: unknown = Reflect.get(implementation, name);
              if (typeof fn === 'function') {
                // Defined, not assigned: assigning over a frozen or getter-only inherited member throws.
                Object.defineProperty(counted, name, {
                  value: (payload: unknown) => {
                    count();
                    return Reflect.apply(fn, implementation, [payload]);
                  },
                  enumerable: true,
                  configurable: true,
                  writable: true,
                });
              }
            }
            return Context.make(tag, counted);
          }),
        ).pipe(Layer.provide(provider.make(context))),
    };
    return instrumented;
  }

  #publish(): void {
    const services = ServiceBroker.describe({
      hostId: this.#hostId,
      providers: this.#providers,
      built: this.#stack?.materialized() ?? [],
      hostKeys: this.#featureKeys,
      upstreamKeys: this.#upstreamKeys,
      calls: this.#calls,
      served: new Set(this.#servedCounts.keys()),
    });
    Effect.runSync(SubscriptionRef.set(this.#services, services));
  }
}

const closeAll = (scopes: readonly Scope.Closeable[]): Effect.Effect<void> =>
  Effect.forEach(scopes, (scope) => Scope.close(scope, Exit.void), { discard: true });

/** A {@link ServiceRuntime} that is destroyed when the scope closes. */
export const make = (options: ServiceRuntimeOptions): Effect.Effect<ServiceRuntime, never, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.sync(() => new ServiceRuntime(options)),
    (runtime) => runtime.destroy(),
  );
