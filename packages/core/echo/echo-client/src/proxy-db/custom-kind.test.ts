//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { Entity, Filter, JsonSchema, Obj, Query, Ref, Relation, Scope, Type } from '@dxos/echo';
import { DXN } from '@dxos/keys';

import { EchoTestBuilder } from '../testing/index.ts';

/** A kind ECHO knows nothing about: a stored JSON schema with a live Effect schema derived from it. */
interface Gadget {
  readonly name: string;
  readonly shapeSchema: JsonSchema.JsonSchema;
  /** Derived member: never stored. */
  readonly shape: Schema.Codec<any, any>;
}

const Gadget = Type.makeKind<Gadget>(DXN.make('org.example.type.gadget', '0.1.0'), {
  kind: 'gadget',
  members: {
    shape: { get: (gadget) => JsonSchema.toEffectSchema(gadget.shapeSchema) },
  },
})(Schema.Struct({ name: Schema.String, shapeSchema: JsonSchema.JsonSchema }));

class Holder extends Type.makeObject<Holder>(DXN.make('org.example.type.holder', '0.1.0'))(
  Schema.Struct({ gadget: Ref.Ref(Gadget) }),
) {}

const makeGadget = (name: string) =>
  Entity.make(Gadget, {
    [Entity.Meta]: { key: `org.example.gadget.${name}`, version: '0.1.0' },
    name,
    shapeSchema: JsonSchema.toJsonSchema(Schema.Struct({ size: Schema.Number })),
  });

describe('custom entity kinds in a database', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  test('a persisted entity keeps its kind and its derived members', async () => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([Gadget, Holder]);

    const gadget = db.add(makeGadget('widget'));
    await db.flush();

    expect(gadget[Entity.KindId]).toBe('gadget');
    expect(Obj.isObject(gadget)).toBe(false);
    expect(Relation.isRelation(gadget)).toBe(false);
    expect(Entity.getDatabase(gadget)).toBe(db);
    expect(Schema.is(gadget.shape)({ size: 1 })).toBe(true);
    expect(Schema.is(gadget.shape)({ size: 'big' })).toBe(false);
    expect(Entity.toJSON(gadget)).not.toHaveProperty('shape');

    const before = gadget.shape;
    Entity.update(gadget, (gadget) => {
      gadget.shapeSchema = JsonSchema.toJsonSchema(Schema.Struct({ size: Schema.String }));
    });
    expect(gadget.shape).not.toBe(before);
    expect(Schema.is(gadget.shape)({ size: 'big' })).toBe(true);
  });

  test('a query by the meta-type returns space and registry entities together', async () => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([Gadget, Holder]);
    const builtin = makeGadget('builtin');
    graph.registry.add([builtin]);
    db.add(makeGadget('stored'));
    await db.flush({ indexes: true });

    const stored = await db.query(Filter.type(Gadget)).run();
    expect(stored.map((gadget) => gadget.name)).toEqual(['stored']);

    const all = await db.query(Query.select(Filter.type(Gadget)).from(Scope.space(), Scope.registry())).run();
    expect(all.map((gadget) => gadget.name).sort()).toEqual(['builtin', 'stored']);
    expect(all.find((gadget) => gadget.name === 'builtin')).toBe(builtin);
  });

  test('a subscribed query sees a new entity before the index does', async () => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([Gadget]);
    const query = db.query(Filter.type(Gadget));
    const seen = new Promise<number>((resolve) => {
      const unsubscribe = query.subscribe(
        () => {
          const count = query.results.length;
          if (count > 0) {
            unsubscribe();
            resolve(count);
          }
        },
        { fire: true },
      );
    });
    db.add(makeGadget('fresh'));
    const started = performance.now();
    expect(await seen).toBe(1);
    expect(performance.now() - started).toBeLessThan(500);
  });

  test('a ref reaches a stored entity by id and a registry entity by key', async () => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([Gadget, Holder]);
    const builtin = makeGadget('builtin');
    graph.registry.add([builtin]);
    const stored = db.add(makeGadget('stored'));

    const toStored = db.add(Obj.make(Holder, { gadget: Ref.make(stored) }));
    const toBuiltin = db.add(
      Obj.make(Holder, { gadget: Ref.fromURI(DXN.make('org.example.gadget.builtin', '0.1.0')) }),
    );
    await db.flush();

    expect(toStored.gadget.target).toBe(stored);
    expect(toBuiltin.gadget.target).toBe(builtin);
    expect(toBuiltin.gadget.target?.shape).toBeDefined();
  });

  test('a reloaded entity is hydrated with its kind and members', async () => {
    const peer = await builder.createPeer({ types: [Gadget] });
    const db = await peer.createDatabase();
    const { id } = db.add(makeGadget('widget'));
    await db.flush();

    await peer.reload();
    const reopened = await peer.openLastDatabase();
    const [gadget] = await reopened.query(Filter.type(Gadget)).run();
    expect(gadget.id).toBe(id);
    expect(gadget[Entity.KindId]).toBe('gadget');
    expect(Schema.is(gadget.shape)({ size: 1 })).toBe(true);
  });
});
