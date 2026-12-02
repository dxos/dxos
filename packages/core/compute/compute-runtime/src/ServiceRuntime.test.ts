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
});
