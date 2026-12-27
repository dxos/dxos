//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import { describe, expect, test } from 'vitest';

import { Filter } from '@dxos/echo';
import { filterMatchValue } from '@dxos/echo/internal';
import * as EffectEx from '@dxos/effect/EffectEx';

import * as Service from './Service.ts';
import * as ServiceRegistry from './ServiceRegistry.ts';

describe('ServiceRegistry', () => {
  test('listing fixes the fields no host fills and prefixes the key', () => {
    const info = ServiceRegistry.listing({
      registry: 'example.com',
      name: 'weather',
      version: '1.0.0',
      methods: ['forecast'],
      metadata: { title: 'Weather', description: 'Forecasts.', source: 'example.com', url: undefined },
    });
    expect(info).toEqual({
      id: 'example.com/weather',
      key: 'example.com/weather',
      host: 'example.com',
      lifecycle: 'call',
      kind: 'contract',
      version: '1.0.0',
      metadata: { title: 'Weather', description: 'Forecasts.', source: 'example.com' },
      methods: ['forecast'],
      properties: [],
      events: [],
      requires: [],
      built: false,
      served: false,
      calls: 0,
    });
    expect(ServiceRegistry.nameOf('example.com', info.key)).toEqual('weather');
    expect(ServiceRegistry.nameOf('other.com', info.key)).toBeUndefined();
  });

  test('listing metadata is matched by Filter.props', () => {
    const info = ServiceRegistry.listing({
      registry: 'example.com',
      name: 'free',
      methods: [],
      metadata: { title: 'Free', description: '', source: 'example.com', auth: 'none' },
    });
    expect(filterMatchValue(Filter.props({ auth: 'none' }).ast, info.metadata)).toBe(true);
    expect(filterMatchValue(Filter.props({ auth: 'apiKey' }).ast, info.metadata)).toBe(false);
  });

  test('methodName writes a raw name in lowerCamelCase', () => {
    expect(ServiceRegistry.methodName('getAddresses')).toEqual('getAddresses');
    expect(ServiceRegistry.methodName('getLatest')).toEqual('getLatest');
    expect(ServiceRegistry.methodName('Province')).toEqual('province');
    expect(ServiceRegistry.methodName('daily_forecast')).toEqual('dailyForecast');
    expect(ServiceRegistry.methodName('geocode-place')).toEqual('geocodePlace');
    expect(ServiceRegistry.methodName('HTTPServerStatus')).toEqual('httpServerStatus');
    expect(ServiceRegistry.methodName('get occupants near')).toEqual('getOccupantsNear');
    expect(ServiceRegistry.methodName('2fa.verify')).toEqual('_2faVerify');
    expect(ServiceRegistry.methodName('{}')).toEqual('call');
  });

  test('methodNames takes the first free candidate, then a numeric suffix', () => {
    expect(
      ServiceRegistry.methodNames([
        ['get addresses'],
        ['get addresses', 'get addresses by id'],
        ['get_addresses', 'get addresses by id'],
        ['run'],
        ['Run'],
      ]),
    ).toEqual(['getAddresses', 'getAddressesById', 'getAddresses2', 'run', 'run2']);
  });

  test('matches every word case-insensitively', () => {
    expect(ServiceRegistry.matches('Geo CODER', ['BC geocoder', undefined])).toBe(true);
    expect(ServiceRegistry.matches('geo weather', ['BC geocoder'])).toBe(false);
    expect(ServiceRegistry.matches(undefined, [])).toBe(true);
    expect(ServiceRegistry.limitOf({})).toEqual(ServiceRegistry.DEFAULT_LIMIT);
    expect(ServiceRegistry.limitOf({ limit: 0 })).toEqual(1);
  });

  test('client wraps failures as CallError naming the method', async () => {
    const info = ServiceRegistry.listing({
      registry: 'example.com',
      name: 'echo',
      methods: ['echo', 'fail'],
      metadata: { title: 'Echo', description: '', source: 'example.com' },
    });
    const client = ServiceRegistry.client(info, (method, payload) =>
      method === 'echo' ? Effect.succeed(payload) : Effect.fail('boom'),
    );
    expect(await EffectEx.runPromise(client.echo({ value: 1 }))).toEqual({ value: 1 });
    const exit = await EffectEx.runPromise(Effect.exit(client.fail(null)));
    expect(Exit.isFailure(exit)).toBe(true);
    const error = Exit.isFailure(exit) ? exit.cause.reasons[0] : undefined;
    expect(error?._tag === 'Fail' && error.error).toBeInstanceOf(Service.CallError);
    expect(error?._tag === 'Fail' && error.error.message).toContain('boom');
  });

  test('cached loads once, and retries after a failure', async () => {
    let runs = 0;
    const load = ServiceRegistry.cached(
      Effect.suspend(() => {
        runs++;
        return runs === 1 ? Effect.fail('first') : Effect.succeed(runs);
      }),
    );
    expect(Exit.isFailure(await EffectEx.runPromise(Effect.exit(load)))).toBe(true);
    const values = await EffectEx.runPromise(Effect.all([load, load, load], { concurrency: 'unbounded' }));
    expect(values).toEqual([2, 2, 2]);
    expect(runs).toEqual(2);
  });
});
