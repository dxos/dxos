//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { DXN, JsonSchema, Type } from '@dxos/echo';
import { TestSchema } from '@dxos/echo/testing';
import type { PluginProtocol } from '@dxos/protocols';

import * as TypeSource from './TypeSource.ts';

const PERSON = Type.getTypename(TestSchema.Person);

/**
 * A registry that holds one type, counts what it is asked, fails while `failing` is set, answers a record that does not
 * decode while `malformed` is set, and adds a `nickname` field under the same version while `extended` is set.
 */
const makeRegistry = () => {
  const requests: string[] = [];
  const state = { failing: false, malformed: false, extended: false };
  const registry: PluginProtocol.TypeRegistry = {
    resolveType: async (typename) => {
      requests.push(typename);
      if (state.failing) {
        throw new Error('The registry is unavailable.');
      }
      return typename === PERSON
        ? {
            typename,
            version: '0.1.0',
            jsonSchema: state.malformed ? { type: 42 } : personSchema(state.extended),
          }
        : undefined;
    },
  };
  return { registry, requests, state };
};

// Each invocation builds its own type source; the isolate's cache outlives it (EDGE-PLUGINS F-3.8).
describe('TypeSource', () => {
  test('two invocations resolving one type ask the registry once', async ({ expect }) => {
    const { registry, requests } = makeRegistry();
    const cache = TypeSource.makeCache();
    for (let invocation = 0; invocation < 2; invocation++) {
      const type = await TypeSource.fromRegistry(registry, cache)(DXN.make(PERSON));
      expect(type).toBeDefined();
    }
    expect(requests).toEqual([PERSON]);
  });

  test('neither an unknown type nor a failure is cached', async ({ expect }) => {
    const { registry, requests, state } = makeRegistry();
    const cache = TypeSource.makeCache();
    const source = TypeSource.fromRegistry(registry, cache);
    expect(await source(DXN.make('org.example.type.unknown'))).toBeUndefined();
    expect(await source(DXN.make('org.example.type.unknown'))).toBeUndefined();
    state.failing = true;
    await expect(source(DXN.make(PERSON))).rejects.toThrow('unavailable');
    state.failing = false;
    expect(await source(DXN.make(PERSON))).toBeDefined();
    expect(requests).toEqual(['org.example.type.unknown', 'org.example.type.unknown', PERSON, PERSON]);
  });

  test('a record that does not decode is not cached', async ({ expect }) => {
    const { registry, requests, state } = makeRegistry();
    const source = TypeSource.fromRegistry(registry, TypeSource.makeCache());
    state.malformed = true;
    await expect(source(DXN.make(PERSON))).rejects.toThrow();
    state.malformed = false;
    expect(await source(DXN.make(PERSON))).toBeDefined();
    expect(requests).toEqual([PERSON, PERSON]);
  });

  test('a stale record is asked for again, so a field published under the same version arrives', async ({ expect }) => {
    const { registry, requests, state } = makeRegistry();
    const clock = { now: 0 };
    const source = TypeSource.fromRegistry(registry, TypeSource.makeCache({ ttl: 1_000, now: () => clock.now }));
    expect(properties(await source(DXN.make(PERSON)))).not.toContain('nickname');
    state.extended = true;
    clock.now = 999;
    expect(properties(await source(DXN.make(PERSON)))).not.toContain('nickname');
    clock.now = 1_000;
    expect(properties(await source(DXN.make(PERSON)))).toContain('nickname');
    expect(requests).toEqual([PERSON, PERSON]);
  });

  test('a registry failure answers the stale record, and the next lookup asks again', async ({ expect }) => {
    const { registry, requests, state } = makeRegistry();
    const clock = { now: 0 };
    const source = TypeSource.fromRegistry(registry, TypeSource.makeCache({ ttl: 1_000, now: () => clock.now }));
    const cached = properties(await source(DXN.make(PERSON)));
    state.failing = true;
    clock.now = 1_000;
    expect(properties(await source(DXN.make(PERSON)))).toEqual(cached);
    state.failing = false;
    state.extended = true;
    expect(properties(await source(DXN.make(PERSON)))).toContain('nickname');
    expect(requests).toEqual([PERSON, PERSON, PERSON]);
  });

  test('a refresh that does not decode answers the stale record', async ({ expect }) => {
    const { registry, state } = makeRegistry();
    const clock = { now: 0 };
    const source = TypeSource.fromRegistry(registry, TypeSource.makeCache({ ttl: 1_000, now: () => clock.now }));
    const cached = properties(await source(DXN.make(PERSON)));
    state.malformed = true;
    clock.now = 1_000;
    expect(properties(await source(DXN.make(PERSON)))).toEqual(cached);
  });

  test('a registry failure keeps a record another lookup refreshed meanwhile', async ({ expect }) => {
    const failure = Promise.withResolvers<never>();
    let calls = 0;
    const registry: PluginProtocol.TypeRegistry = {
      resolveType: async (typename) => {
        calls++;
        return calls === 2 ? failure.promise : { typename, version: '0.1.0', jsonSchema: personSchema(calls > 1) };
      },
    };
    const clock = { now: 0 };
    const source = TypeSource.fromRegistry(registry, TypeSource.makeCache({ ttl: 1_000, now: () => clock.now }));
    await source(DXN.make(PERSON));
    clock.now = 1_000;
    const failing = source(DXN.make(PERSON));
    expect(properties(await source(DXN.make(PERSON)))).toContain('nickname');
    failure.reject(new Error('The registry is unavailable.'));
    expect(properties(await failing)).toContain('nickname');
    expect(properties(await source(DXN.make(PERSON)))).toContain('nickname');
    expect(calls).toBe(3);
  });

  test('a failed first lookup answers a record another lookup stored meanwhile', async ({ expect }) => {
    const failure = Promise.withResolvers<never>();
    let calls = 0;
    const registry: PluginProtocol.TypeRegistry = {
      resolveType: async (typename) => {
        calls++;
        return calls === 1 ? failure.promise : { typename, version: '0.1.0', jsonSchema: personSchema(false) };
      },
    };
    const source = TypeSource.fromRegistry(registry, TypeSource.makeCache());
    const failing = source(DXN.make(PERSON));
    const stored = properties(await source(DXN.make(PERSON)));
    failure.reject(new Error('The registry is unavailable.'));
    expect(properties(await failing)).toEqual(stored);
  });

  test('holds a bounded number of types, dropping the least recently used', async ({ expect }) => {
    const cache = TypeSource.makeCache({ capacity: 2 });
    const record = (typename: string): PluginProtocol.TypeRecord => ({ typename, version: '0.1.0', jsonSchema: {} });
    cache.set('a', record('a'));
    cache.set('b', record('b'));
    expect(cache.get('a')).toBeDefined();
    cache.set('c', record('c'));
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBeDefined();
    expect(cache.get('c')).toBeDefined();
  });
});

const personSchema = (extended: boolean) => {
  const jsonSchema = JsonSchema.toJsonSchema(TestSchema.Person);
  return extended
    ? { ...jsonSchema, properties: { ...jsonSchema.properties, nickname: { type: 'string' } } }
    : jsonSchema;
};

const properties = (type: unknown) =>
  Type.isType(type) ? Object.keys(JsonSchema.toJsonSchema(type).properties ?? {}) : [];
