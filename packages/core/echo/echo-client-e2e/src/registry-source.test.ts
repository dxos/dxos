//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { Annotation, type Database, DXN, Entity, Filter, JsonSchema, Obj, Query, Scope, Type } from '@dxos/echo';
import { RegistryImpl, type RegistrySource } from '@dxos/echo-client';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { PublicKey, type URI } from '@dxos/keys';
import { openAndClose } from '@dxos/test-utils';

const TYPENAME = 'com.example.type.remote';
const VERSION = '0.1.0';

describe('registry sources', () => {
  test('a type the registry does not hold resolves from the source and is then registered', async ({ expect }) => {
    const { db } = await setup();
    const registry = makeMockRegistry();
    db.graph.registerRegistrySource(registry.source);

    expect(db.graph.registry.getByURI(DXN.make(TYPENAME, VERSION))).toBeUndefined();
    const type = await queryType(db, TYPENAME);
    expect(type).toBeDefined();
    expect(type && Type.getTypename(type)).toBe(TYPENAME);
    expect(db.graph.registry.getByURI(DXN.make(TYPENAME, VERSION))).toBe(type);

    // Registered now, so the source is not asked again.
    expect(await queryType(db, TYPENAME)).toBe(type);
    expect(registry.requests).toHaveLength(1);
  });

  test('the resolved type creates objects', async ({ expect }) => {
    const { db } = await setup();
    db.graph.registerRegistrySource(makeMockRegistry().source);

    const type = await queryType(db, TYPENAME);
    expect(type && Type.isObject(type)).toBe(true);
    if (type === undefined || !Type.isObject(type)) {
      return;
    }
    const object = db.add(Obj.make(type, { title: 'From a published type' }));
    expect(Obj.getTypename(object)).toBe(TYPENAME);
  });

  test('the source is not asked for a type the registry holds', async ({ expect }) => {
    const { db } = await setup();
    const registry = makeMockRegistry();
    db.graph.registerRegistrySource(registry.source);

    expect(await queryType(db, Type.getTypename(Type.Type))).toBe(Type.Type);
    expect(registry.requests).toHaveLength(0);
  });

  test('a type no source knows resolves to undefined', async ({ expect }) => {
    const { db } = await setup();
    const registry = makeMockRegistry();
    db.graph.registerRegistrySource(registry.source);

    expect(await queryType(db, 'com.example.type.unknown')).toBeUndefined();
    expect(registry.requests).toHaveLength(1);
  });

  test('a failing source reads as a missing type', async ({ expect }) => {
    const { db } = await setup();
    db.graph.registerRegistrySource(makeMockRegistry({ fail: true }).source);

    expect(await queryType(db, TYPENAME)).toBeUndefined();
  });

  test('without a source the type is missing; unregistering removes the source', async ({ expect }) => {
    const { db } = await setup();
    const registry = makeMockRegistry();
    const unregister = db.graph.registerRegistrySource(registry.source);
    unregister();

    expect(await queryType(db, TYPENAME)).toBeUndefined();
    expect(registry.requests).toHaveLength(0);
  });

  test('a stalled source does not hold a query past its timeout', async ({ expect }) => {
    const { db } = await setup();
    db.graph.registerRegistrySource({ resolve: () => new Promise(() => {}) });

    const started = Date.now();
    const types = await db
      .query(Query.select(Filter.and(Filter.type(Type.Type), Filter.key(TYPENAME))).from(Scope.registry()))
      .run({ timeout: 200 });
    expect(types).toHaveLength(0);
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  test('a query outside the registry does not ask the source', async ({ expect }) => {
    const { db } = await setup();
    const registry = makeMockRegistry();
    db.graph.registerRegistrySource(registry.source);

    expect(await queryType(db, TYPENAME, [Scope.space()])).toBeUndefined();
    expect(registry.requests).toHaveLength(0);
  });

  test('a registry query by an entity key other than a type resolves it from the source', async ({ expect }) => {
    const { db } = await setup();
    const registry = makeMockRegistry();
    db.graph.registerRegistrySource(registry.source);

    const [entity] = await db.query(Query.select(Filter.key(THING_KEY)).from(Scope.registry())).run();
    expect(entity && Obj.getMeta(entity).key).toBe(THING_KEY);
    expect(registry.requests).toEqual([`dxn:${THING_KEY}`]);
  });

  test('a registry query that names no key lists what the source enumerates, asking it once', async ({ expect }) => {
    const { db } = await setup();
    const registry = makeMockRegistry();
    db.graph.registerRegistrySource(registry.source);

    const listTypes = () => db.query(Query.select(Filter.type(Type.Type)).from(Scope.registry())).run();
    expect((await listTypes()).map((type) => Type.getTypename(type))).toContain(TYPENAME);
    expect((await listTypes()).map((type) => Type.getTypename(type))).toContain(TYPENAME);
    expect(registry.queries).toBe(1);
    expect(registry.requests).toHaveLength(0);
  });

  test('a query that negates a key enumerates instead of resolving the key', async ({ expect }) => {
    const { db } = await setup();
    const registry = makeMockRegistry();
    db.graph.registerRegistrySource(registry.source);

    await db
      .query(Query.select(Filter.and(Filter.type(Type.Type), Filter.not(Filter.key(TYPENAME)))).from(Scope.registry()))
      .run();
    expect(registry.queries).toBe(1);
    expect(registry.requests).toHaveLength(0);
  });

  test('a versioned key resolves its versioned URI', async ({ expect }) => {
    const { db } = await setup();
    const registry = makeMockRegistry();
    db.graph.registerRegistrySource(registry.source);

    await db.query(Query.select(Filter.key(TYPENAME, { version: VERSION })).from(Scope.registry())).run();
    expect(registry.requests).toEqual([String(DXN.make(TYPENAME, VERSION))]);
  });

  test('a source added after a query has enumerated is asked by the next run of it', async ({ expect }) => {
    const { db } = await setup();
    const first = makeMockRegistry();
    const second = makeMockRegistry();
    db.graph.registerRegistrySource(first.source);
    const listTypes = () => db.query(Query.select(Filter.type(Type.Type)).from(Scope.registry())).run();

    await listTypes();
    db.graph.registerRegistrySource(second.source);
    await listTypes();
    expect(second.queries).toBe(1);
  });

  test('a source that throws synchronously leaves the next source to answer', async ({ expect }) => {
    const { db } = await setup();
    db.graph.registerRegistrySource({
      resolve: () => {
        throw new Error('not a promise');
      },
    });
    db.graph.registerRegistrySource(makeMockRegistry().source);

    expect(await queryType(db, TYPENAME)).toBeDefined();
  });

  test('a failed enumeration is asked again on the next run of the query', async ({ expect }) => {
    const { db } = await setup();
    let queries = 0;
    db.graph.registerRegistrySource({
      resolve: async () => undefined,
      query: async () => {
        queries++;
        if (queries === 1) {
          throw new Error('registry unavailable');
        }
        return [remoteType()];
      },
    });
    const listTypes = () => db.query(Query.select(Filter.type(Type.Type)).from(Scope.registry())).run();

    expect((await listTypes()).map((type) => Type.getTypename(type))).not.toContain(TYPENAME);
    expect((await listTypes()).map((type) => Type.getTypename(type))).toContain(TYPENAME);
    expect(queries).toBe(2);
  });

  test('removing an enumerated entity lets the next run of the query enumerate again', async ({ expect }) => {
    const { db } = await setup();
    const registry = makeMockRegistry();
    db.graph.registerRegistrySource(registry.source);
    const listTypes = () => db.query(Query.select(Filter.type(Type.Type)).from(Scope.registry())).run();
    const remote = (await listTypes()).find((type) => Type.getTypename(type) === TYPENAME);
    if (remote === undefined) {
      throw new Error('the source did not enumerate the remote type');
    }

    expect(db.graph.registry.remove(remote.id)).toBe(true);
    expect((await listTypes()).map((type) => Type.getTypename(type))).toContain(TYPENAME);
    expect(registry.queries).toBe(2);
  });

  test('first() asks the sources, as run() does', async ({ expect }) => {
    const { db } = await setup();
    db.graph.registerRegistrySource(makeMockRegistry().source);

    const type = await db
      .query(Query.select(Filter.and(Filter.type(Type.Type), Filter.key(TYPENAME))).from(Scope.registry()))
      .firstOrUndefined();
    expect(type && Type.getTypename(type)).toBe(TYPENAME);
  });

  test('a replaced source does not register a second copy of what the first one did', async ({ expect }) => {
    const { db } = await setup();
    const listTypes = () => db.query(Query.select(Filter.type(Type.Type)).from(Scope.registry())).run();
    const count = async () => (await listTypes()).filter((type) => Type.getTypename(type) === TYPENAME).length;

    const unregister = db.graph.registerRegistrySource(makeMockRegistry().source);
    expect(await count()).toBe(1);
    unregister();
    db.graph.registerRegistrySource(makeMockRegistry().source);
    expect(await count()).toBe(1);
  });

  test('enumerations that return two versions of one key register both', async ({ expect }) => {
    const { db } = await setup();
    const thing = (version: string) =>
      Obj.make(Remote, { [Obj.Meta]: { key: THING_KEY, version }, title: `Thing ${version}` });
    const versions = ['1.0.0'];
    db.graph.registerRegistrySource({ resolve: async () => undefined, query: async () => versions.map(thing) });
    const listVersions = async () =>
      (await db.query(Query.select(Filter.type(Remote)).from(Scope.registry())).run())
        .filter((entity) => Obj.getMeta(entity).key === THING_KEY)
        .map((entity) => Obj.getMeta(entity).version)
        .sort();

    expect(await listVersions()).toEqual(['1.0.0']);
    versions.push('1.0.0', '2.0.0', '2.0.0');
    const unregister = db.graph.registerRegistrySource({
      resolve: async () => undefined,
      query: async () => versions.map(thing),
    });
    expect(await listVersions()).toEqual(['1.0.0', '2.0.0']);
    unregister();
  });

  test('removing a source removes what it added, so a replacement publishing other keys does not accumulate', async ({
    expect,
  }) => {
    const { db } = await setup();
    const thing = (key: string) => Obj.make(Remote, { [Obj.Meta]: { key }, title: key });
    const publishing = (key: string): RegistrySource => ({
      resolve: async () => undefined,
      query: async () => [thing(key)],
    });
    const listKeys = async () =>
      (await db.query(Query.select(Filter.type(Remote)).from(Scope.registry())).run())
        .map((entity) => Obj.getMeta(entity).key)
        .sort();

    const unregister = db.graph.registerRegistrySource(publishing('com.example.thing.a'));
    expect(await listKeys()).toEqual(['com.example.thing.a']);
    unregister();
    db.graph.registerRegistrySource(publishing('com.example.thing.b'));
    expect(await listKeys()).toEqual(['com.example.thing.b']);
  });

  test('an answer that lands after its registration was removed is dropped, even if the source was added again', async ({
    expect,
  }) => {
    const { db } = await setup();
    const answers: ((entities: Entity.Unknown[]) => void)[] = [];
    const source: RegistrySource = {
      resolve: async () => undefined,
      query: () => new Promise((resolve) => answers.push(resolve)),
    };
    const thing = (key: string) => Obj.make(Remote, { [Obj.Meta]: { key }, title: key });
    const heldKeys = () =>
      db.graph.registry
        .list()
        .map((entity) => Entity.getMeta(entity)?.key)
        .filter((key) => key !== undefined);

    const unregister = db.graph.registerRegistrySource(source);
    const stale = db.query(Query.select(Filter.type(Remote)).from(Scope.registry())).run();
    await expect.poll(() => answers.length).toBe(1);
    unregister();
    db.graph.registerRegistrySource(source);
    answers[0]([thing('com.example.thing.stale')]);
    await stale;
    expect(heldKeys()).not.toContain('com.example.thing.stale');

    const fresh = db.query(Query.select(Filter.type(Remote)).from(Scope.registry())).run();
    await expect.poll(() => answers.length).toBe(2);
    answers[1]([thing('com.example.thing.fresh')]);
    await fresh;
    expect(heldKeys()).toContain('com.example.thing.fresh');
  });

  test('a URI resolved by a source removed while it answered resolves to nothing', async ({ expect }) => {
    const registry = new RegistryImpl({});
    let answer: ((entity: Entity.Unknown | undefined) => void) | undefined;
    const unregister = registry.addSource({
      resolve: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });

    const resolved = registry.resolve(DXN.make(THING_KEY));
    await expect.poll(() => answer !== undefined).toBe(true);
    unregister();
    answer?.(Obj.make(Remote, { [Obj.Meta]: { key: THING_KEY }, title: 'Stale' }));
    expect(await resolved).toBeUndefined();
    expect(registry.getByURI(`dxn:${THING_KEY}`)).toBeUndefined();
  });

  test('a source that replaces one still answering is asked, by the pending lookup and by a new one', async ({
    expect,
  }) => {
    const registry = new RegistryImpl({});
    let answerA: ((entity: Entity.Unknown | undefined) => void) | undefined;
    const removeA = registry.addSource({
      resolve: () =>
        new Promise((resolve) => {
          answerA = resolve;
        }),
    });
    const pending = registry.resolve(DXN.make(THING_KEY));
    await expect.poll(() => answerA !== undefined).toBe(true);

    removeA();
    registry.addSource({
      resolve: async () => Obj.make(Remote, { [Obj.Meta]: { key: THING_KEY }, title: 'From B' }),
    });
    const fresh = await registry.resolve(DXN.make(THING_KEY));
    expect(fresh && Entity.getMeta(fresh)?.key).toBe(THING_KEY);

    answerA?.(undefined);
    const replaced = await pending;
    expect(replaced && Entity.getMeta(replaced)?.key).toBe(THING_KEY);
  });

  test("an entity added directly over a source's survives that source's removal", async ({ expect }) => {
    const registry = new RegistryImpl({});
    const removeSource = registry.addSource({
      resolve: async () => Obj.make(Remote, { [Obj.Meta]: { key: THING_KEY }, title: 'From the source' }),
    });
    const fromSource = await registry.resolve(DXN.make(THING_KEY));
    if (fromSource === undefined) {
      throw new Error('the source did not resolve the key');
    }

    registry.remove(fromSource.id);
    registry.add([fromSource]);
    removeSource();
    expect(registry.get(fromSource.id)).toBeDefined();
  });

  test('a lookup that resumes after another resolved the URI returns that entity, not a second copy', async ({
    expect,
  }) => {
    const registry = new RegistryImpl({});
    let answerA: ((entity: Entity.Unknown | undefined) => void) | undefined;
    const removeA = registry.addSource({
      resolve: () =>
        new Promise((resolve) => {
          answerA = resolve;
        }),
    });
    const pending = registry.resolve(DXN.make(THING_KEY));
    await expect.poll(() => answerA !== undefined).toBe(true);

    removeA();
    // B rebuilds the entity under a new id each time it is asked.
    registry.addSource({
      resolve: async () => Obj.make(Remote, { [Obj.Meta]: { key: THING_KEY }, title: 'From B' }),
    });
    const fresh = await registry.resolve(DXN.make(THING_KEY));
    answerA?.(undefined);
    expect((await pending)?.id).toBe(fresh?.id);
    expect(registry.list().filter((entity) => Entity.getMeta(entity)?.key === THING_KEY)).toHaveLength(1);
  });

  test('a source that cannot enumerate leaves an unkeyed query to the local registry', async ({ expect }) => {
    const { db } = await setup();
    const registry = makeMockRegistry();
    db.graph.registerRegistrySource({ resolve: registry.source.resolve });

    const types = await db.query(Query.select(Filter.type(Type.Type)).from(Scope.registry())).run();
    expect(types.map((type) => Type.getTypename(type))).not.toContain(TYPENAME);
  });

  test('a reactive query picks up the type once the remote registry answers', async ({ expect }) => {
    const { db } = await setup();
    db.graph.registerRegistrySource(makeMockRegistry().source);

    const result = db.query(
      Query.select(Filter.and(Filter.type(Type.Type), Filter.key(TYPENAME))).from(Scope.registry()),
    );
    let unsubscribe: (() => void) | undefined;
    const typename = await new Promise<string | undefined>((resolve) => {
      unsubscribe = result.subscribe(() => {
        const [type] = result.results;
        if (type !== undefined) {
          resolve(Type.getTypename(type));
        }
      });
    });
    unsubscribe?.();
    expect(typename).toBe(TYPENAME);
  });

  // `db.add` is synchronous and never asks a source: an operation declares the types it writes (`Operation.make({ types })`).
  test('adding an object of an unregistered type throws, with or without a source', async ({ expect }) => {
    const { db } = await setup();
    expect(() => db.add(Obj.make(Remote, { title: 'Unregistered' }))).toThrow(/Schema not registered/);

    const registry = makeMockRegistry();
    db.graph.registerRegistrySource(registry.source);
    expect(() => db.add(Obj.make(Remote, { title: 'Unregistered' }))).toThrow(/Schema not registered/);
    expect(registry.requests).toHaveLength(0);
  });

  test('loading an object of an unregistered type resolves its schema from the source', async ({ expect }) => {
    const { db } = await setup();
    db.graph.registerRegistrySource(makeMockRegistry().source);

    const schema = await db.graph
      .createRefResolver({ context: { space: db.spaceId } })
      .resolveSchema(DXN.make(TYPENAME));
    expect(schema).toBeDefined();
  });

  // A plugin bundle on EDGE loads an object another plugin published the type of, e.g. plugin-space updating a
  // plugin-projects Project: the load has to resolve the type, or the object arrives with no schema to write through.
  test('an object of an unregistered type loaded by reference has its schema', async ({ expect }) => {
    const { db, peer } = await setup();
    db.graph.registry.add([Remote]);
    const written = db.add(Obj.make(Remote, { title: 'Published elsewhere' }));
    await db.flush();

    // A second client, as another bundle's isolate is: it never registered `Remote`, only the source knows it.
    const reader = await peer.openDatabase(db.spaceKey, db.rootUrl, { client: await peer.createClient() });
    const registry = makeMockRegistry();
    reader.graph.registerRegistrySource(registry.source);
    expect(reader.graph.registry.getByURI(DXN.make(TYPENAME, VERSION))).toBeUndefined();

    const loaded = await reader.makeRef(Obj.getURI(written)).load();
    expect(Obj.getTypename(loaded)).toBe(TYPENAME);
    Obj.update(loaded, (loaded) => {
      Obj.setValue(loaded, ['title'], 'Updated by another plugin');
    });
    expect(Reflect.get(loaded, 'title')).toBe('Updated by another plugin');
    expect(registry.requests).toHaveLength(1);
  });

  test('queried objects of an unregistered type have their type, asked for once', async ({ expect }) => {
    const { reader } = await setupReader(['First', 'Second']);
    const registry = makeMockRegistry();
    reader.graph.registerRegistrySource(registry.source);

    const objects = await reader.query(Query.select(Filter.type(DXN.make(TYPENAME, VERSION)))).run();
    expect(objects.map((object) => Obj.getLabel(object)).sort()).toEqual(['First', 'Second']);
    expect(objects.every((object) => Obj.getType(object) !== undefined)).toBe(true);
    expect(registry.requests).toHaveLength(1);
  });

  test('an object whose type no source supplies is still returned, and a later load asks again', async ({ expect }) => {
    const { reader, written } = await setupReader(['First', 'Second']);
    const failing = makeMockRegistry({ fail: true });
    const unregister = reader.graph.registerRegistrySource(failing.source);

    const query = () => reader.query(Query.select(Filter.id(written[0].id))).run();
    const [first] = await query();
    expect(first?.id).toBe(written[0].id);
    expect(Obj.getType(first)).toBeUndefined();
    expect(failing.requests).toHaveLength(1);

    unregister();
    reader.graph.registerRegistrySource(makeMockRegistry().source);
    const second = await reader.makeRef(Obj.getURI(written[1])).load();
    expect(Obj.getLabel(second)).toBe('Second');
    // The type is the registry's now, so the object loaded without it has it too.
    expect(Obj.getLabel(first)).toBe('First');
  });

  test('a stalled source does not withhold a queried object', async ({ expect }) => {
    const { reader, written } = await setupReader(['First']);
    reader.graph.registerRegistrySource({ resolve: () => new Promise(() => {}) });

    const [object] = await reader.query(Query.select(Filter.id(written[0].id))).run({ timeout: 10_000 });
    expect(object?.id).toBe(written[0].id);
    expect(Obj.getType(object)).toBeUndefined();
  });

  test('loading an object of a registered type does not ask the source', async ({ expect }) => {
    const { db } = await setup();
    db.graph.registry.add([Remote]);
    const registry = makeMockRegistry();
    db.graph.registerRegistrySource(registry.source);
    const written = db.add(Obj.make(Remote, { title: 'Registered' }));
    await db.flush();

    await db.makeRef(Obj.getURI(written)).load();
    expect(registry.requests).toHaveLength(0);
  });
});

/** A type another plugin publishes; this database never registers it and sees only its JSON Schema. */
class Remote extends Type.makeObject<Remote>(DXN.make(TYPENAME, VERSION))(
  Schema.Struct({ title: Schema.String }).pipe(Annotation.LabelAnnotation.set(['title'])),
) {}

/** The JSON Schema a bundle's catalog carries for the type, which is what EDGE's type registry returns. */
const remoteJsonSchema = JsonSchema.toJsonSchema(Remote);

/** A keyed entity another plugin publishes, as a skill or an operation is. */
const THING_KEY = 'com.example.thing.remote';

/** Rebuilt as a static type, as a host does with the JSON Schema a registry returns. */
const remoteType = () => Type.makeObject(DXN.make(TYPENAME, VERSION))(JsonSchema.toEffectSchema(remoteJsonSchema));

/** An async registry that counts its lookups and listings, standing in for EDGE's registry of published plugins. */
const makeMockRegistry = (options: { fail?: boolean } = {}) => {
  const requests: string[] = [];
  let queries = 0;
  const source: RegistrySource = {
    resolve: async (uri: URI.URI) => {
      requests.push(uri);
      await new Promise((resolve) => setTimeout(resolve, 5));
      if (options.fail) {
        throw new Error('registry unavailable');
      }
      if (!DXN.isDXN(uri)) {
        return undefined;
      }
      if (DXN.getName(uri) === TYPENAME) {
        return remoteType();
      }
      return DXN.getName(uri) === THING_KEY
        ? Obj.make(Remote, { [Obj.Meta]: { key: THING_KEY }, title: 'A published thing' })
        : undefined;
    },
    query: async () => {
      queries++;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return [remoteType()];
    },
  };
  return {
    source,
    requests,
    get queries() {
      return queries;
    },
  };
};

const setup = async () => {
  const builder = new EchoTestBuilder();
  await openAndClose(builder);
  const peer = await builder.createPeer();
  const db = await peer.createDatabase(PublicKey.random());
  return { db, peer };
};

/** A database holding objects of `Remote`, and a second client of it, as another bundle's isolate is, that lacks the type. */
const setupReader = async (titles: readonly string[]) => {
  const { db, peer } = await setup();
  db.graph.registry.add([Remote]);
  const written = titles.map((title) => db.add(Obj.make(Remote, { title })));
  await db.flush({ indexes: true });
  const reader = await peer.openDatabase(db.spaceKey, db.rootUrl, { client: await peer.createClient() });
  return { written, reader };
};

/** The registrations of a typename; the registry asks the registry sources for what it lacks. */
const queryType = async (
  db: Database.Database,
  typename: string,
  scopes: (ReturnType<typeof Scope.space> | ReturnType<typeof Scope.registry>)[] = [Scope.registry()],
) => {
  const [type] = await db
    .query(Query.select(Filter.and(Filter.type(Type.Type), Filter.key(typename))).from(...scopes))
    .run();
  return type;
};
