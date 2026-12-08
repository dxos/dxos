//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Context from 'effect/Context';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';

import * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { Filter } from '@dxos/echo';
import { SpaceId } from '@dxos/keys';

import * as ServiceLink from './ServiceLink.ts';
import * as ServiceRuntime from './ServiceRuntime.ts';

const Echo = Service.make('org.dxos.test.echo', {
  version: '0.1.0',
  methods: { shout: { payload: Schema.String, success: Schema.String } },
  properties: {},
  events: {},
});

const Greeter = Service.make('org.dxos.test.greeter', {
  version: '0.1.0',
  methods: { greet: { payload: Schema.String, success: Schema.String } },
  properties: {},
  events: {},
});

/** A contract several providers share, told apart by what each states about itself. */
const Quote = Service.make('org.dxos.test.quote', {
  version: '0.1.0',
  metadata: { markets: Schema.Array(Schema.String), costPerCall: Schema.Number },
  methods: { quote: { payload: Schema.String, success: Schema.String } },
  properties: {},
  events: {},
});

const quoteProvider = (id: string, metadata: Service.Metadata<typeof Quote>) =>
  Service.provide(Quote, {
    id,
    lifecycle: 'application',
    metadata,
    make: () => Layer.succeed(Quote, { quote: (symbol) => Effect.succeed(`${symbol} by ${id}`) }),
  });

/** A plain tag: reachable only by reference, in its own host. */
class Clock extends Context.Service<Clock, { readonly now: () => number }>()('org.dxos.test.clock') {}

const echoProvider = Service.provide(Echo, {
  lifecycle: 'application',
  make: () => Layer.succeed(Echo, { shout: (text) => Effect.succeed(text.toUpperCase()) }),
});

/** Local, but bound to the remote `Echo` it requires. */
const greeterProvider = Service.provide(Greeter, {
  lifecycle: 'application',
  requires: [Echo],
  make: () =>
    Layer.effect(
      Greeter,
      Effect.gen(function* () {
        const echo = yield* Echo;
        return { greet: (name) => echo.shout(`hello ${name}`) };
      }),
    ),
});

const clockProvider = Service.provide(Clock, {
  lifecycle: 'application',
  make: () => Layer.succeed(Clock, { now: () => 42 }),
});

/** A remote host serving `Echo`, and a local one bound to it as upstream. */
const makeMesh = Effect.gen(function* () {
  const [localLink, remoteLink] = ServiceLink.pair();
  const remote = yield* ServiceRuntime.make({ hostId: 'edge', providers: [echoProvider] });
  yield* remote.serve(remoteLink);
  const upstream = yield* ServiceRuntime.connect(localLink, { hostId: 'edge' });
  const local = yield* ServiceRuntime.make({
    hostId: 'local',
    providers: [greeterProvider, clockProvider],
    upstream,
  });
  return { local, remote, upstream };
});

describe('ServiceRuntime', () => {
  it.effect('binds a local provider to a contract the upstream host serves', () =>
    Effect.gen(function* () {
      const { local, remote } = yield* makeMesh;
      const greeter = yield* ServiceBroker.resolve(Greeter, {}).pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, local.broker),
      );
      expect(yield* greeter.greet('mesh')).toEqual('HELLO MESH');

      const [info] = (yield* local.route('local').services.get).filter((service) => service.key === Greeter.key);
      expect(info.requires).toEqual([{ key: Echo.key, binding: 'remote' }]);
      expect(info.built).toBe(true);
      expect(info.calls).toBe(1);
      expect((yield* remote.broker.services.get).find((service) => service.key === Echo.key)?.calls).toBe(1);
    }),
  );

  it.effect('routes the gateway to one side of the mesh', () =>
    Effect.gen(function* () {
      const { local } = yield* makeMesh;
      const resolve = <I, S>(tag: Context.Key<I, S>, route: ServiceRuntime.Route) =>
        ServiceBroker.resolve(tag, {}).pipe(
          Effect.provideService(ServiceBroker.ServiceBroker, local.route(route)),
          Effect.result,
        );

      expect((yield* resolve(Clock, 'local'))._tag).toEqual('Success');
      // A plain tag never crosses the wire.
      expect((yield* resolve(Clock, 'remote'))._tag).toEqual('Failure');
      expect((yield* resolve(Echo, 'local'))._tag).toEqual('Failure');
      const echo = yield* resolve(Echo, 'auto');
      expect(echo._tag).toEqual('Success');
    }),
  );

  it.effect("lists both hosts' services through the gateway", () =>
    Effect.gen(function* () {
      const { local } = yield* makeMesh;
      const services = yield* local.broker.services.get;
      expect(services.map((service) => [service.host, service.key])).toEqual([
        ['local', Greeter.key],
        ['local', Clock.key],
        ['edge', Echo.key],
      ]);
    }),
  );

  it.effect("lists the upstream host's services over rpc", () =>
    Effect.gen(function* () {
      const { upstream } = yield* makeMesh;
      const services = yield* upstream.broker.services.get;
      expect(services.map((service) => [service.key, service.kind, service.methods])).toEqual([
        [Echo.key, 'contract', ['shout']],
      ]);
    }),
  );

  it.effect('resolves remotely only the contracts the other host serves', () =>
    Effect.gen(function* () {
      // Space-scoped, so the host builds it for its own callers but never serves it over rpc.
      const spaceEcho = Service.provide(Echo, {
        lifecycle: 'space',
        make: () => Layer.succeed(Echo, { shout: (text) => Effect.succeed(text) }),
      });
      const [localLink, remoteLink] = ServiceLink.pair();
      const remote = yield* ServiceRuntime.make({ hostId: 'edge', providers: [spaceEcho] });
      yield* remote.serve(remoteLink);
      yield* ServiceBroker.resolve(Echo, { space: SpaceId.random() }).pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, remote.broker),
      );
      const upstream = yield* ServiceRuntime.connect(localLink, { hostId: 'edge' });

      const [info] = yield* upstream.broker.services.get;
      expect([info.built, info.served]).toEqual([true, false]);
      const resolved = yield* ServiceBroker.resolve(Echo, {}).pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, upstream.broker),
        Effect.result,
      );
      expect(resolved._tag).toEqual('Failure');
    }),
  );

  it.live('bounds a queued first resolution by the timeout too', () =>
    Effect.gen(function* () {
      const remote = yield* ServiceRuntime.make({ hostId: 'edge', providers: [echoProvider] });
      const [localLink, remoteLink] = ServiceLink.pair();
      const serveScope = yield* Scope.make();
      yield* remote.serve(remoteLink).pipe(Scope.provide(serveScope));
      const upstream = yield* ServiceRuntime.connect(localLink, { hostId: 'edge', timeout: Duration.millis(200) });
      yield* Scope.close(serveScope, Exit.void);
      const resolve = ServiceBroker.resolve(Echo, {}).pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, upstream.broker),
        Effect.result,
      );
      const start = Date.now();
      const results = yield* Effect.all([resolve, resolve, resolve], { concurrency: 'unbounded' });
      expect(results.map((result) => result._tag)).toEqual(['Failure', 'Failure', 'Failure']);
      // Queued callers share one window instead of waiting a window each.
      expect(Date.now() - start).toBeLessThan(500);
    }),
  );

  it.live('stops serving one link when its scope closes, and keeps serving the others', () =>
    Effect.gen(function* () {
      const remote = yield* ServiceRuntime.make({ hostId: 'edge', providers: [echoProvider] });
      const [firstLocal, firstRemote] = ServiceLink.pair();
      const [secondLocal, secondRemote] = ServiceLink.pair();
      const firstScope = yield* Scope.make();
      yield* remote.serve(firstRemote).pipe(Scope.provide(firstScope));
      yield* remote.serve(secondRemote);

      const shout = (link: ServiceLink.Link) =>
        Effect.gen(function* () {
          const call = yield* ServiceLink.call(Echo.group, link.open());
          return yield* Service.toStub(Echo, call).shout('hi');
        }).pipe(Effect.scoped, Effect.timeoutOption(Duration.millis(500)));

      expect(yield* shout(firstLocal)).toEqual(Option.some('HI'));
      yield* Scope.close(firstScope, Exit.void);
      // A port the closed link hands over afterwards is refused, so the call never answers.
      expect(yield* shout(firstLocal)).toEqual(Option.none());
      expect(yield* shout(secondLocal)).toEqual(Option.some('HI'));
    }),
  );

  it.effect('lists an upstream contract that is not served as missing, not remote', () =>
    Effect.gen(function* () {
      const spaceEcho = Service.provide(Echo, {
        lifecycle: 'space',
        make: () => Layer.succeed(Echo, { shout: (text) => Effect.succeed(text) }),
      });
      const [localLink, remoteLink] = ServiceLink.pair();
      const remote = yield* ServiceRuntime.make({ hostId: 'edge', providers: [spaceEcho] });
      yield* remote.serve(remoteLink);
      yield* ServiceBroker.resolve(Echo, { space: SpaceId.random() }).pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, remote.broker),
      );
      const upstream = yield* ServiceRuntime.connect(localLink, { hostId: 'edge' });
      const local = yield* ServiceRuntime.make({ hostId: 'local', providers: [greeterProvider], upstream });
      yield* Effect.yieldNow;
      const [greeter] = yield* local.route('local').services.get;
      expect(greeter.requires).toEqual([{ key: Echo.key, binding: 'missing' }]);
    }),
  );

  it.effect('stops listing a contract as served once its serve() scope closes', () =>
    Effect.gen(function* () {
      const remote = yield* ServiceRuntime.make({ hostId: 'edge', providers: [echoProvider] });
      const [, remoteLink] = ServiceLink.pair();
      const serveScope = yield* Scope.make();
      yield* remote.serve(remoteLink).pipe(Scope.provide(serveScope));
      expect((yield* remote.broker.services.get)[0].served).toBe(true);
      yield* Scope.close(serveScope, Exit.void);
      expect((yield* remote.broker.services.get)[0].served).toBe(false);
    }),
  );

  it.live('fails a first resolution when the other host stops answering', () =>
    Effect.gen(function* () {
      const remote = yield* ServiceRuntime.make({ hostId: 'edge', providers: [echoProvider] });
      const [localLink, remoteLink] = ServiceLink.pair();
      const serveScope = yield* Scope.make();
      yield* remote.serve(remoteLink).pipe(Scope.provide(serveScope));
      const upstream = yield* ServiceRuntime.connect(localLink, { hostId: 'edge', timeout: Duration.millis(200) });
      yield* Scope.close(serveScope, Exit.void);
      const resolved = yield* ServiceBroker.resolve(Echo, {}).pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, upstream.broker),
        Effect.result,
      );
      expect(resolved._tag).toEqual('Failure');
    }),
  );

  it.effect('shares one client between concurrent first resolutions', () =>
    Effect.gen(function* () {
      const { upstream } = yield* makeMesh;
      const [first, second] = yield* Effect.all([ServiceBroker.resolve(Echo, {}), ServiceBroker.resolve(Echo, {})], {
        concurrency: 'unbounded',
      }).pipe(Effect.provideService(ServiceBroker.ServiceBroker, upstream.broker));
      expect(first).toBe(second);
    }),
  );

  it.effect('counts calls to a frozen implementation', () =>
    Effect.gen(function* () {
      const frozen = Service.provide(Echo, {
        lifecycle: 'application',
        make: () => Layer.succeed(Echo, Object.freeze({ shout: (text: string) => Effect.succeed(text) })),
      });
      const runtime = yield* ServiceRuntime.make({ hostId: 'local', providers: [frozen] });
      const echo = yield* ServiceBroker.resolve(Echo, {}).pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, runtime.broker),
      );
      expect(yield* echo.shout('hi')).toEqual('hi');
      expect((yield* runtime.broker.services.get)[0].calls).toBe(1);
    }),
  );
});

describe('ServiceBroker.query', () => {
  /** One provider of `Quote` in each host, so a query has to look in both and call one over rpc. */
  const makeQuoteMesh = Effect.gen(function* () {
    const [localLink, remoteLink] = ServiceLink.pair();
    const remote = yield* ServiceRuntime.make({
      hostId: 'edge',
      providers: [quoteProvider('stocks', { markets: ['stock', 'etf'], costPerCall: 0 })],
    });
    yield* remote.serve(remoteLink);
    const upstream = yield* ServiceRuntime.connect(localLink, { hostId: 'edge' });
    return yield* ServiceRuntime.make({
      hostId: 'local',
      providers: [quoteProvider('crypto', { markets: ['crypto'], costPerCall: 2 }), echoProvider],
      upstream,
    });
  });

  it.effect('lists every provider of a contract, in both hosts, with its typed metadata', () =>
    Effect.gen(function* () {
      const local = yield* makeQuoteMesh;
      const found = yield* ServiceBroker.query(Quote).pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, local.broker),
      );
      expect(found.map(({ info, metadata }) => [info.id, info.host, metadata.markets, metadata.costPerCall])).toEqual([
        ['crypto', 'local', ['crypto'], 2],
        ['stocks', 'edge', ['stock', 'etf'], 0],
      ]);
      expect(found.map(({ id, host }) => [id, host])).toEqual([
        ['crypto', 'local'],
        ['stocks', 'edge'],
      ]);
      // Asked for by the contract alone, the first listed provider answers.
      const quote = yield* ServiceBroker.get(Quote).pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, local.broker),
      );
      expect(yield* quote.quote('BTC')).toEqual('BTC by crypto');
    }),
  );

  it.effect('filters on metadata and reaches the chosen provider, by reference or over rpc', () =>
    Effect.gen(function* () {
      const local = yield* makeQuoteMesh;
      const quoteFor = (market: string, symbol: string) =>
        Effect.gen(function* () {
          const [source] = yield* ServiceBroker.query(Quote, Filter.props({ markets: Filter.contains(market) }));
          return yield* (yield* source).quote(symbol);
        }).pipe(Effect.provideService(ServiceBroker.ServiceBroker, local.broker));

      expect(yield* quoteFor('crypto', 'BTC')).toEqual('BTC by crypto');
      expect(yield* quoteFor('etf', 'VT')).toEqual('VT by stocks');
      const free = yield* ServiceBroker.query(Quote, Filter.props({ costPerCall: Filter.lte(0) })).pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, local.broker),
      );
      expect(free.map(({ info }) => info.id)).toEqual(['stocks']);
    }),
  );

  it.effect('lists a single provider declared against the contract itself, and nothing of another contract', () =>
    Effect.gen(function* () {
      const local = yield* makeQuoteMesh;
      const found = yield* ServiceBroker.query(Echo).pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, local.broker),
      );
      expect(found.map(({ info }) => info.key)).toEqual([Echo.key]);
      expect(found[0].metadata).toBeUndefined();
      expect(yield* (yield* found[0]).shout('hi')).toEqual('HI');
    }),
  );

  it.effect('finds providers by key alone, filters their listed metadata, and calls them by method name', () =>
    Effect.gen(function* () {
      const local = yield* makeQuoteMesh;
      const listed = yield* ServiceBroker.list.pipe(Effect.provideService(ServiceBroker.ServiceBroker, local.broker));
      expect(listed.filter(({ contract }) => contract === Quote.key).map(({ key }) => key)).toEqual([
        Service.instanceKey(Quote.key, 'crypto'),
        Service.instanceKey(Quote.key, 'stocks'),
      ]);
      const found = yield* ServiceBroker.query(Quote.key, Filter.props({ costPerCall: Filter.lte(5) })).pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, local.broker),
      );
      expect(found.map(({ id, host, metadata }) => [id, host, metadata.markets])).toEqual([
        ['crypto', 'local', ['crypto']],
        ['stocks', 'edge', ['stock', 'etf']],
      ]);
      // One by reference in this host, one over rpc, neither through a contract the caller holds.
      const answers: unknown[] = [];
      for (const instance of found) {
        const client = yield* instance;
        answers.push(yield* client.quote('BTC'));
      }
      expect(answers).toEqual(['BTC by crypto', 'BTC by stocks']);
      // Each provider decodes the JSON by its own contract, in either host.
      for (const instance of found) {
        const client = yield* instance;
        expect(yield* Effect.flip(client.quote(42))).toBeInstanceOf(Service.CallError);
      }

      const free = yield* ServiceBroker.query(Quote.key, Filter.props({ costPerCall: Filter.lte(0) })).pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, local.broker),
      );
      expect(free.map(({ id }) => id)).toEqual(['stocks']);
      const none = yield* ServiceBroker.query('org.dxos.test.unknown').pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, local.broker),
      );
      expect(none).toEqual([]);
    }).pipe(Effect.scoped),
  );
});

describe('ServiceBroker.describe', () => {
  it('reports built per provider and binds only on a provider of a broader lifecycle', () => {
    const appEcho = Service.provide(Echo, {
      lifecycle: 'application',
      make: () => Layer.succeed(Echo, { shout: (text) => Effect.succeed(text) }),
    });
    const spaceEcho = Service.provide(Echo, {
      lifecycle: 'space',
      make: () => Layer.succeed(Echo, { shout: (text) => Effect.succeed(text) }),
    });
    const spaceOnly = Service.provide(Clock, {
      lifecycle: 'space',
      make: () => Layer.succeed(Clock, { now: () => 0 }),
    });
    const appConsumer = Service.provide(Greeter, {
      lifecycle: 'application',
      requires: [Clock],
      make: () => Layer.succeed(Greeter, { greet: (name) => Effect.succeed(name) }),
    });
    const services = ServiceBroker.describe({
      hostId: 'local',
      providers: [appEcho, spaceEcho, spaceOnly, appConsumer],
      built: [appEcho],
      hostKeys: new Set(),
      upstreamKeys: new Set([Clock.key]),
      calls: new Map([[appEcho, 3]]),
    });
    // Both providers of Echo share the default id; only the one that built reads as built, or was called.
    expect(services.map((service) => service.built)).toEqual([true, false, false, false]);
    expect(services.map((service) => service.calls)).toEqual([3, 0, 0, 0]);
    // A space provider cannot stand under an application one, so the upstream binding is what counts.
    expect(services[3].requires).toEqual([{ key: Clock.key, binding: 'remote' }]);
  });
});
