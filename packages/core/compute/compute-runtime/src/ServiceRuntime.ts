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
import * as Schedule from 'effect/Schedule';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';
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

/** How a host lists its services to another over rpc; a consumer reads it as the upstream resolver's `services`. */
const ServicesWire = Service.make('org.dxos.compute.services', {
  version: '0.1.0',
  methods: {},
  properties: { services: Schema.Array(ServiceBroker.ServiceInfo) },
  events: {},
});

//
// Upstream
//

/** How long a read of the other host's services waits before it lists nothing. */
const LIST_TIMEOUT = Duration.seconds(5);

/** How long after the other host's listing ends it is subscribed to again. */
const LIST_RETRY = Duration.seconds(1);

/**
 * Whether the host that lists `service` serves it over rpc: `serve` registers only the application
 * contracts it could build then, so one built later, or scoped, is listed but not reachable.
 */
const isServed = (service: ServiceBroker.ServiceInfo): boolean => service.served === true;

/** Another host, reached over a link. */
export interface Upstream {
  readonly hostId: string;
  /**
   * Resolves a contract the other host serves to an rpc stub; anything else is not available. Its
   * `services` are the other host's, read over rpc.
   */
  readonly resolver: ServiceBroker.ServiceBroker;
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
    const wire = Service.toStub(ServicesWire, yield* ServiceLink.call(ServicesWire.group, link.open()));
    // A broken link lists nothing rather than failing the reader; the port reports no closure, so a read is bounded.
    const services: ServiceBroker.Services = {
      get: wire.services.get.pipe(
        Effect.timeout(LIST_TIMEOUT),
        Effect.orElseSucceed(() => []),
      ),
      changes: wire.services.changes.pipe(Stream.catchCause(() => Stream.make([]))),
    };
    // Keyed like a context so a lookup returns the type the requested tag names.
    const stubs = new Map<string, unknown>();
    const cached = <I, S>(tag: Context.Key<I, S>) => Context.getOption(Context.makeUnsafe<unknown>(stubs), tag);

    const resolver = ServiceBroker.make(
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
          // A stub for a contract the other host lacks would bind and then fail on every call.
          const listed = yield* services.get;
          if (!listed.some((service) => service.key === tag.key && isServed(service))) {
            return yield* Effect.fail(notAvailable);
          }
          // Built in the connection's scope, not the resolution's: a slice keeps the stub after its resolver returns.
          const call = yield* ServiceLink.call(tag.group, link.open()).pipe(Scope.provide(scope));
          stubs.set(tag.key, Service.toStubMembers(tag, call));
          return yield* Effect.fromOption(cached(tag)).pipe(Effect.mapError(() => notAvailable));
        }),
      { services },
    );

    return { hostId: options.hostId, resolver };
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
 * Its {@link resolver} is the host's gateway: everything is reached through it — the system's
 * services (a process manager, the database), the host's own providers by reference, and the
 * contracts of the upstream host by rpc. Its `services` list both hosts' services. The resolver is itself a feature of the host, so a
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
  readonly #services = Effect.runSync(SubscriptionRef.make<readonly ServiceBroker.ServiceInfo[]>([]));
  #upstreamKeys = new Set<string>();
  /** Open {@link serve} registrations per provider; only a registered provider can be called by a connected host. */
  readonly #served = new Map<string, number>();
  #upstreamFiber: Fiber.Fiber<void> | undefined;

  readonly #localResolver: ServiceBroker.ServiceBroker;
  readonly #resolver: ServiceBroker.ServiceBroker;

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
    const gateway = ServiceBroker.make((tag, context) => this.#localResolver.resolve(tag, context), {
      services: localServices,
    });
    const composed = options.upstream ? ServiceBroker.compose(gateway, options.upstream.resolver) : gateway;
    this.#resolver = ServiceBroker.make(
      (tag, context) => composed.resolve(tag, context).pipe(Effect.ensuring(Effect.sync(() => this.#publish()))),
      { services: composed.services },
    );

    const services = features.reduce(
      (context, feature) => Context.merge(context, feature.context),
      Context.merge(host, Context.make(ServiceBroker.ServiceBroker, this.#resolver)),
    );
    this.#stack = new LayerStack.LayerStack({
      hostId: options.hostId,
      layers: this.#providers,
      services,
      upstream: options.upstream?.resolver,
    });
    const stackResolver = this.#stack.getServiceBroker();
    this.#localResolver = ServiceBroker.make(
      (tag, context) => stackResolver.resolve(tag, context).pipe(Effect.ensuring(Effect.sync(() => this.#publish()))),
      { services: localServices },
    );

    if (options.upstream) {
      this.#upstreamFiber = Effect.runFork(
        options.upstream.resolver.services.changes.pipe(
          Stream.runForEach((services) =>
            Effect.sync(() => {
              this.#upstreamKeys = new Set(services.filter(isServed).map((service) => service.key));
              this.#publish();
            }),
          ),
          Effect.ignore,
          // `connect` ends the stream when the link fails, so the listing is re-read until the link is back.
          Effect.repeat(Schedule.spaced(LIST_RETRY)),
          Effect.asVoid,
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
  get resolver(): ServiceBroker.ServiceBroker {
    return this.#resolver;
  }

  /** The gateway narrowed to one side of the mesh. */
  route(route: Route): ServiceBroker.ServiceBroker {
    switch (route) {
      case 'auto':
        return this.#resolver;
      case 'local':
        return this.#localResolver;
      case 'remote':
        return this.#upstream?.resolver ?? ServiceBroker.empty;
    }
  }

  /**
   * Serves the list of the host's services and every application contract it provides to the host
   * at the other end of `link`, until the scope closes.
   */
  serve(link: ServiceLink.Link): Effect.Effect<void, never, Scope.Scope> {
    return Effect.gen({ self: this }, function* () {
      const scope = yield* Effect.scope;
      const router = yield* RpcRouter.make;
      yield* this.#serveContract(router, ServicesWire, {
        services: { get: SubscriptionRef.get(this.#services), changes: SubscriptionRef.changes(this.#services) },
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
          this.#served.set(provider.id, (this.#served.get(provider.id) ?? 0) + 1);
          yield* Effect.addFinalizer(() =>
            Effect.sync(() => {
              const open = (this.#served.get(provider.id) ?? 1) - 1;
              if (open > 0) {
                this.#served.set(provider.id, open);
              } else {
                this.#served.delete(provider.id);
              }
              this.#publish();
            }),
          );
        }
      }
      this.#publish();
      // The link outlives this scope, so a port it opens afterwards is ignored rather than served by a closed router.
      let open = true;
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          open = false;
        }),
      );
      link.onServe((port) => {
        if (open) {
          Effect.runFork(ServiceLink.serve(router, port).pipe(Scope.provide(scope)));
        }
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
              // Read through the prototype too, so a class instance's methods are counted and kept.
              const fn =
                typeof implementation === 'object' && implementation !== null
                  ? Reflect.get(implementation, name)
                  : undefined;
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
    const services = ServiceBroker.describe({
      hostId: this.#hostId,
      providers: this.#providers,
      built: this.#stack?.materialized() ?? [],
      hostKeys: this.#featureKeys,
      upstreamKeys: this.#upstreamKeys,
      calls: this.#calls,
    }).map((service) => ({ ...service, served: this.#served.has(service.id) }));
    Effect.runSync(SubscriptionRef.set(this.#services, services));
  }
}

/** A {@link ServiceRuntime} that is destroyed when the scope closes. */
export const make = (options: ServiceRuntimeOptions): Effect.Effect<ServiceRuntime, never, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.sync(() => new ServiceRuntime(options)),
    (runtime) => runtime.destroy(),
  );

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};
