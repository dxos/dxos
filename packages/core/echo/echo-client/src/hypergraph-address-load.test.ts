//
// Copyright 2026 DXOS.org
//

import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Filter, Obj, Relation } from '@dxos/echo';
import { TestSchema } from '@dxos/echo/testing';
import { EFK, SpaceId, URI } from '@dxos/keys';

import { type LoadBackend } from './core-db/index.ts';
import { type EchoDatabase } from './proxy-db/index.ts';
import { EchoTestBuilder, type EchoTestPeer } from './testing/index.ts';

describe('load by echo-fk address', () => {
  let builder: EchoTestBuilder;
  let peer: EchoTestPeer;
  let db: EchoDatabase;
  /** The URIs the backends were asked to load. */
  let asked: string[];

  beforeEach(async () => {
    asked = [];
    builder = await new EchoTestBuilder().open();
    peer = await builder.createPeer({ types: [TestSchema.Person, TestSchema.HasManager] });
    db = await peer.createDatabase();
  });

  afterEach(async () => {
    await builder.close();
  });

  const makeRow = (name: string, id: string, spaceId: SpaceId = db.spaceId) => {
    const address = EFK.make({ spaceId, mount: 'crm', id });
    return Obj.fromJSON(Obj.toJSON(Obj.make(TestSchema.Person, { name })), { uri: address });
  };

  /** Answers by address, from memory or only behind a load. */
  const backendOf = (rows: Map<string, Obj.Unknown>, { cached }: { cached: boolean }): LoadBackend => ({
    probe: (uri) => {
      const row = cached ? rows.get(uri) : undefined;
      return row && { result: row, strongDeps: [] };
    },
    load: (uri, _source, set) => {
      asked.push(uri);
      const row = rows.get(uri);
      queueMicrotask(() => (row ? set('ready', { result: row, strongDeps: [] }) : set('unavailable', undefined)));
      return () => {};
    },
  });

  /** Fails its first loads, as a source that is briefly down does. */
  const failing = (backend: LoadBackend, { times }: { times: number }): LoadBackend => {
    let failures = 0;
    return {
      probe: backend.probe,
      load: (uri, source, set) => {
        if (failures === times) {
          return backend.load(uri, source, set);
        }
        failures++;
        asked.push(uri);
        queueMicrotask(() => set('unavailable', undefined));
        return () => {};
      },
    };
  };

  const resolve = (uri: URI.URI) =>
    db.graph.createRefResolver({ context: { space: db.spaceId } }).resolve(uri, { source: 'disk' });

  test('an echo-fk ref loads through the backend and asks nothing else', async ({ expect }) => {
    const row = await makeRow('Row', 'organizations/12');
    const address = Obj.getURI(row);
    db.graph.registerFallbackLoadBackend(db.spaceId, backendOf(new Map([[address, row]]), { cached: false }));

    expect(await db.makeRef(address).load()).toBe(row);
    expect(asked).toEqual([address]);
  });

  test('ref.target is undefined, then the row, once the backend answers', async ({ expect }) => {
    const row = await makeRow('Row', 'organizations/12');
    const address = Obj.getURI(row);
    db.graph.registerFallbackLoadBackend(db.spaceId, backendOf(new Map([[address, row]]), { cached: false }));
    const ref = db.makeRef(address);
    let resolved = 0;
    ref.onResolved(() => resolved++);

    expect(ref.target).toBeUndefined();
    await expect.poll(() => resolved).toBe(1);
    expect(ref.target).toBe(row);
    expect(asked).toEqual([address]);
  });

  test('ref.target of a missing row asks the backend once, and peek never', async ({ expect }) => {
    const address = EFK.make({ spaceId: db.spaceId, mount: 'crm', id: 'organizations/12' });
    db.graph.registerFallbackLoadBackend(db.spaceId, backendOf(new Map(), { cached: false }));
    const ref = db.makeRef(address);

    expect(ref.peek()).toBeUndefined();
    expect(asked).toEqual([]);
    expect(ref.target).toBeUndefined();
    await Promise.resolve();
    expect(ref.target).toBeUndefined();
    expect(asked).toEqual([address]);
  });

  test('ref.load asks the backend again after it failed, though ref.target holds the load', async ({ expect }) => {
    const row = await makeRow('Row', 'organizations/12');
    const address = Obj.getURI(row);
    const backend = failing(backendOf(new Map([[address, row]]), { cached: false }), { times: 1 });
    db.graph.registerFallbackLoadBackend(db.spaceId, backend);
    const ref = db.makeRef(address);

    expect(ref.target).toBeUndefined();
    expect(await ref.tryLoad()).toBeUndefined();
    expect(asked).toEqual([address]);
    expect(await ref.load()).toBe(row);
    expect(asked).toEqual([address, address]);
    expect(ref.target).toBe(row);
  });

  test('a row that comes into memory resolves a load held since it was missing', async ({ expect }) => {
    const row = await makeRow('Row', 'organizations/12');
    const address = Obj.getURI(row);
    const rows = new Map<string, Obj.Unknown>();
    db.graph.registerFallbackLoadBackend(db.spaceId, backendOf(rows, { cached: true }));
    const request = resolve(address);
    expect(await request.wait()).toBeUndefined();

    rows.set(address, row);
    expect(db.makeRef(address).target).toBe(row);
    expect(request.getResult()).toBe(row);
    expect(asked).toEqual([address]);
    request.abort();
  });

  test('the atom of a ref sends one load', async ({ expect }) => {
    const row = await makeRow('Row', 'organizations/12');
    const address = Obj.getURI(row);
    db.graph.registerFallbackLoadBackend(db.spaceId, backendOf(new Map([[address, row]]), { cached: false }));
    const registry = AtomRegistry.make();
    const { atom } = db.makeRef(address);
    const unmount = registry.mount(atom);

    await expect.poll(() => registry.get(atom)).toBe(row);
    expect(asked).toEqual([address]);
    unmount();
  });

  test('with no backend the ref dangles, and resolves when one is registered', async ({ expect }) => {
    const row = await makeRow('Row', 'organizations/12');
    const address = Obj.getURI(row);
    const request = resolve(address);
    expect(await request.wait()).toBeUndefined();
    expect(await db.makeRef(address).tryLoad()).toBeUndefined();

    db.graph.registerFallbackLoadBackend(db.spaceId, backendOf(new Map([[address, row]]), { cached: false }));
    await expect.poll(() => request.getResult()).toBe(row);
    request.abort();
  });

  test('a ref to a row of a removed mount dangles, and resolves again when the mount returns', async ({ expect }) => {
    const row = await makeRow('Row', 'organizations/12');
    const address = Obj.getURI(row);
    const backend = backendOf(new Map([[address, row]]), { cached: false });
    const ref = db.makeRef(address);
    let resolved = 0;
    ref.onResolved(() => resolved++);
    db.graph.registerFallbackLoadBackend(db.spaceId, backend);
    expect(ref.target).toBeUndefined();
    await expect.poll(() => resolved).toBe(1);
    expect(ref.target).toBe(row);

    db.graph.unregisterFallbackLoadBackend(db.spaceId, backend);
    expect(ref.target).toBeUndefined();
    expect(await ref.tryLoad()).toBeUndefined();

    db.graph.registerFallbackLoadBackend(db.spaceId, backend);
    await expect.poll(() => resolved).toBe(2);
    expect(ref.target).toBe(row);
    expect(await ref.load()).toBe(row);
  });

  test('an address of another space resolves through the backend of that space, and to nothing without one', async ({
    expect,
  }) => {
    const otherSpaceId = SpaceId.random();
    const row = await makeRow('Row', 'organizations/12', otherSpaceId);
    const address = Obj.getURI(row);
    const rows = new Map([[address, row]]);
    const own: string[] = [];
    const ownBackend: LoadBackend = {
      probe: (uri) => {
        own.push(uri);
        return undefined;
      },
      load: (uri, _source, set) => {
        own.push(uri);
        set('unavailable', undefined);
        return () => {};
      },
    };
    db.graph.registerFallbackLoadBackend(db.spaceId, ownBackend);
    const ref = db.makeRef(address);
    expect(ref.target).toBeUndefined();
    expect(await ref.tryLoad()).toBeUndefined();
    expect(asked).toEqual([]);

    db.graph.registerFallbackLoadBackend(otherSpaceId, backendOf(rows, { cached: false }));
    expect(await ref.load()).toBe(row);
    expect(new Set(asked)).toEqual(new Set([address]));
    expect(own).toEqual([]);
  });

  test('another spelling of an address resolves to nothing and asks nothing', async ({ expect }) => {
    const row = await makeRow('Row', 'organizations/12');
    db.graph.registerFallbackLoadBackend(db.spaceId, backendOf(new Map([[Obj.getURI(row), row]]), { cached: true }));
    const uri = URI.make(`echo-fk:${db.spaceId}:crm:organizations/12`);
    const ref = db.makeRef(uri);
    expect(ref.target).toBeUndefined();
    expect(await ref.tryLoad()).toBeUndefined();
    expect(await resolve(uri).wait()).toBeUndefined();
    expect(asked).toEqual([]);
  });

  test('an object of the space with the same id is not the row', async ({ expect }) => {
    const row = await makeRow('Row', 'organizations/12');
    const address = Obj.getURI(row);
    db.add(Obj.make(TestSchema.Person, { id: row.id, name: 'Look-alike' }));
    await db.flush({ indexes: true });
    db.graph.registerFallbackLoadBackend(db.spaceId, backendOf(new Map(), { cached: false }));

    expect(db.getObjectById(row.id)).toBeDefined();
    expect(await db.makeRef(address).tryLoad()).toBeUndefined();
    expect(db.makeRef(address).target).toBeUndefined();
  });

  describe('a relation that ends on a row', () => {
    let row: Obj.Unknown;
    let backend: LoadBackend;

    beforeEach(async () => {
      const target = await makeRow('Row', 'organizations/12');
      row = target;
      backend = backendOf(new Map([[Obj.getURI(row), row]]), { cached: false });
      const alice = db.add(Obj.make(TestSchema.Person, { name: 'Alice' }));
      db.add(Relation.make(TestSchema.HasManager, { [Relation.Source]: alice, [Relation.Target]: target }));
      await db.flush({ indexes: true });
      await peer.reload();
      db = await peer.openLastDatabase();
    });

    test('is found again after a reload', async ({ expect }) => {
      db.graph.registerFallbackLoadBackend(db.spaceId, backend);

      const [found] = await db.query(Filter.type(TestSchema.HasManager)).run();
      expect(Relation.getTargetURI(found)).toBe(Obj.getURI(row));
      expect(Relation.getTarget(found)).toBe(row);
    });

    test('is not returned without the backend, and is returned once it is registered', async ({ expect }) => {
      expect(await db.query(Filter.type(TestSchema.HasManager)).run()).toEqual([]);

      db.graph.registerFallbackLoadBackend(db.spaceId, backend);
      await expect.poll(async () => (await db.query(Filter.type(TestSchema.HasManager)).run()).length).toBe(1);
    });

    test('is returned by the next query once ref.load brought the row after a failure', async ({ expect }) => {
      db.graph.registerFallbackLoadBackend(db.spaceId, failing(backend, { times: 2 }));
      expect(await db.query(Filter.type(TestSchema.HasManager)).run()).toEqual([]);

      const ref = db.makeRef(Obj.getURI(row));
      expect(await ref.tryLoad()).toBeUndefined();
      expect(await ref.load()).toBe(row);
      const [found] = await db.query(Filter.type(TestSchema.HasManager)).run();
      expect(Relation.getTarget(found)).toBe(row);
    });

    test.for(['unregistered', 'replaced'] as const)(
      'lets go of the row when the backend is %s, and takes that of the next',
      async (change, { expect }) => {
        db.graph.registerFallbackLoadBackend(db.spaceId, backend);
        const [found] = await db.query(Filter.type(TestSchema.HasManager)).run();
        const address = Obj.getURI(row);
        const ref = db.makeRef(address);
        expect(Relation.getTarget(found)).toBe(row);
        expect(await ref.load()).toBe(row);

        if (change === 'unregistered') {
          db.graph.unregisterFallbackLoadBackend(db.spaceId, backend);
        } else {
          db.graph.registerFallbackLoadBackend(db.spaceId, backendOf(new Map(), { cached: false }));
        }
        expect(() => Relation.getTarget(found)).toThrow('Relation target could not be resolved');
        expect(ref.target).toBeUndefined();
        expect(await ref.tryLoad()).toBeUndefined();
        expect(await db.query(Filter.type(TestSchema.HasManager)).run()).toEqual([]);

        const next = await makeRow('Next', 'organizations/12');
        db.graph.registerFallbackLoadBackend(db.spaceId, backendOf(new Map([[address, next]]), { cached: false }));
        await expect.poll(() => ref.peek()).toBe(next);
        expect(await ref.load()).toBe(next);
        const [again] = await db.query(Filter.type(TestSchema.HasManager)).run();
        expect(Relation.getTarget(again)).toBe(next);
      },
    );
  });
});
