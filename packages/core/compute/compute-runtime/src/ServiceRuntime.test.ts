//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';

import * as Service from '@dxos/compute/Service';
import * as ServiceResolver from '@dxos/compute/ServiceResolver';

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
      const greeter = yield* ServiceResolver.resolve(Greeter, {}).pipe(
        Effect.provideService(ServiceResolver.ServiceResolver, local.resolver),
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
        ServiceResolver.resolve(tag, {}).pipe(
          Effect.provideService(ServiceResolver.ServiceResolver, local.route(route)),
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

  it.effect("lists the upstream host's services over rpc", () =>
    Effect.gen(function* () {
      const { upstream } = yield* makeMesh;
      const services = yield* upstream.resolver.services.get;
      expect(services.map((service) => [service.key, service.kind, service.methods])).toEqual([
        [Echo.key, 'contract', ['shout']],
      ]);
    }),
  );
});
