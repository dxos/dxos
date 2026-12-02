//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';

import * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';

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

/** A provider whose implementation is a class instance, so its methods live on the prototype. */
class LoudEcho {
  shout(text: string) {
    return Effect.succeed(text.toUpperCase());
  }
}

const classEchoProvider = Service.provide(Echo, {
  lifecycle: 'application',
  make: () => Layer.succeed(Echo, new LoudEcho()),
});

/** Requires a plain tag no host here provides, so it can never be built. */
const clockedGreeterProvider = Service.provide(Greeter, {
  lifecycle: 'application',
  requires: [Clock],
  make: () =>
    Layer.effect(
      Greeter,
      Effect.gen(function* () {
        const clock = yield* Clock;
        return { greet: (name) => Effect.succeed(`${name} at ${clock.now()}`) };
      }),
    ),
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
        Effect.provideService(ServiceBroker.ServiceBroker, local.resolver),
      );
      expect(yield* greeter.greet('mesh')).toEqual('HELLO MESH');

      const [info] = (yield* local.route('local').services.get).filter((service) => service.key === Greeter.key);
      expect(info.requires).toEqual([{ key: Echo.key, binding: 'remote' }]);
      expect(info.built).toBe(true);
      expect(info.calls).toBe(1);
      expect((yield* remote.resolver.services.get).find((service) => service.key === Echo.key)?.calls).toBe(1);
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
      const services = yield* local.resolver.services.get;
      expect(services.map((service) => [service.host, service.key])).toEqual([
        ['local', Greeter.key],
        ['local', Clock.key],
        ['edge', Echo.key],
      ]);
    }),
  );

  it.effect('counts calls to a provider whose methods are on its prototype', () =>
    Effect.gen(function* () {
      const runtime = yield* ServiceRuntime.make({ hostId: 'local', providers: [classEchoProvider] });
      const echo = yield* ServiceBroker.resolve(Echo, {}).pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, runtime.resolver),
      );
      expect(yield* echo.shout('hi')).toEqual('HI');
      expect((yield* runtime.resolver.services.get).find((service) => service.key === Echo.key)?.calls).toBe(1);
    }),
  );

  it.effect('does not bind to a contract the upstream host lists but cannot serve', () =>
    Effect.gen(function* () {
      const [localLink, remoteLink] = ServiceLink.pair();
      const remote = yield* ServiceRuntime.make({ hostId: 'edge', providers: [clockedGreeterProvider] });
      yield* remote.serve(remoteLink);
      const upstream = yield* ServiceRuntime.connect(localLink, { hostId: 'edge' });

      const listed = yield* upstream.resolver.services.get;
      expect(listed.map((service) => [service.key, service.built, service.served])).toEqual([
        [Greeter.key, false, false],
      ]);
      const result = yield* ServiceBroker.resolve(Greeter, {}).pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, upstream.resolver),
        Effect.result,
      );
      expect(result._tag).toEqual('Failure');
    }),
  );

  it.effect('keeps a contract served while another link still serves it', () =>
    Effect.gen(function* () {
      const remote = yield* ServiceRuntime.make({ hostId: 'edge', providers: [echoProvider] });
      const [firstLocal, firstRemote] = ServiceLink.pair();
      const [secondLocal, secondRemote] = ServiceLink.pair();
      const first = yield* Scope.make();
      yield* remote.serve(firstRemote).pipe(Scope.provide(first));
      yield* remote.serve(secondRemote);
      yield* Scope.close(first, Exit.void);
      firstLocal.close();

      const upstream = yield* ServiceRuntime.connect(secondLocal, { hostId: 'edge' });
      const echo = yield* ServiceBroker.resolve(Echo, {}).pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, upstream.resolver),
      );
      expect(yield* echo.shout('still here')).toEqual('STILL HERE');
    }),
  );

  it.effect("lists the upstream host's services over rpc", () =>
    Effect.gen(function* () {
      const { upstream } = yield* makeMesh;
      const services = yield* upstream.resolver.services.get;
      expect(services.map((service) => [service.key, service.kind, service.methods, service.served])).toEqual([
        [Echo.key, 'contract', ['shout'], true],
      ]);
    }),
  );
});
