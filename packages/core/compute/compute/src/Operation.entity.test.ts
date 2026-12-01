//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Entity, Filter, Obj, Query, Ref, Relation, Scope, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN } from '@dxos/keys';
import { Text } from '@dxos/schema';

import * as Operation from './Operation.ts';
import * as OperationHandlerSet from './OperationHandlerSet.ts';

/** What `Trigger` becomes: it refs an operation, whichever way that operation is defined. */
class Trigger extends Type.makeObject<Trigger>(DXN.make('org.example.type.spikeTrigger', '0.1.0'))(
  Schema.Struct({
    operation: Ref.Ref(Operation.Definition),
    input: Schema.optional(Schema.Record(Schema.String, Schema.Any)),
  }),
) {}

const Double = Operation.make({
  meta: { key: DXN.make('org.example.operation.double'), version: '0.1.0', name: 'Double' },
  input: Schema.Struct({ value: Schema.Number }),
  output: Schema.Struct({ value: Schema.Number }),
});

const DoubleHandler = Double.pipe(Operation.withHandler(({ value }) => Effect.succeed({ value: value * 2 })));

/** Handlers may invoke other operations; none of these do. */
const run = <A>(effect: Effect.Effect<A, unknown, Operation.Service>): Promise<A> =>
  EffectEx.runPromise(
    effect.pipe(
      Effect.provideService(
        Operation.Service,
        Operation.Service.of({
          invoke: () => Effect.die('not available'),
          schedule: () => Effect.die('not available'),
          invokePromise: () => Promise.reject(new Error('not available')),
        }),
      ),
      Effect.orDie,
    ),
  );

describe('Operation.Definition is an ECHO entity', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  test('a declared definition is an ECHO entity', ({ expect }) => {
    expect(Entity.isEntity(Double)).toBe(true);
    expect(Operation.isDefinition(Double)).toBe(true);
    expect(Double[Entity.KindId]).toBe('operation');
    expect(Obj.isObject(Double)).toBe(false);
    expect(Relation.isRelation(Double)).toBe(false);

    // It has the shape a definition has today, so its consumers take it unchanged.
    expect(Operation.isOperationDefinition(Double)).toBe(true);
    expect(Double.meta.key).toEqual(DXN.make('org.example.operation.double'));
    expect(Double.meta.name).toBe('Double');
    expect(Operation.toolName(Double)).toBe('org-example-operation-double');
    // The schemas are the ones written in code, not a JSON Schema round trip.
    expect(Schema.is(Double.input)({ value: 1 })).toBe(true);
    expect(Double.inputSchema).toMatchObject({ type: 'object' });
  });

  test('a definition survives its JSON form, as a catalog sends it', async ({ expect }) => {
    const json = Entity.toJSON(Double);
    const restored = await Obj.fromJSON(json);
    expect(Operation.isDefinition(restored)).toBe(true);
    if (Operation.isDefinition(restored)) {
      expect(String(restored.meta.key)).toBe(String(Double.meta.key));
      expect(Schema.is(restored.input)({ value: 1 })).toBe(true);
    }
  });

  test('a definition with a handler is a plain value around the entity', ({ expect }) => {
    expect(Entity.isEntity(DoubleHandler)).toBe(false);
    expect(Operation.isDefinition(DoubleHandler)).toBe(false);
    expect(Operation.isWithHandler(DoubleHandler)).toBe(true);
    expect(DoubleHandler.definition).toBe(Double);
    // It still reads as a definition, so a handler set and `invoke` take it as they do today.
    expect(Operation.isOperationDefinition(DoubleHandler)).toBe(true);
    expect(Operation.isOperationWithHandler(DoubleHandler)).toBe(true);
    expect(DoubleHandler.meta.key).toEqual(Double.meta.key);
    // The definition carries no code, so the existing guard tells the two apart.
    expect(Operation.isOperationWithHandler(Double)).toBe(false);
  });

  test('the registry holds the definition itself, and its code is found by key', async ({ expect }) => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([Operation.Definition, Double]);

    const [found] = await db.query(Query.select(Filter.type(Operation.Definition)).from(Scope.registry())).run();
    // No `deserialize`: the query returns the declared value, with the schemas it was written with.
    expect(found).toBe(Double);

    const byKey = await db
      .query(
        Query.select(Filter.and(Filter.type(Operation.Definition), Filter.key(Double.meta.key))).from(Scope.registry()),
      )
      .run();
    expect(byKey).toEqual([Double]);

    const handlers = OperationHandlerSet.make(DoubleHandler);
    const bound = await EffectEx.runPromise(OperationHandlerSet.getHandler(handlers, found));
    expect(await run(bound.handler({ value: 21 }))).toEqual({ value: 42 });
  });

  test('a trigger refs an operation in the registry by key and one in the space by id', async ({ expect }) => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([Operation.Definition, Trigger, Double]);

    const script = db.add(
      Operation.makeScript({
        meta: { key: DXN.make('org.example.operation.report'), name: 'Report' },
        source: Operation.inlineScript('print(input.value)', { dialect: Operation.ScriptDialects.Effect }),
      }),
    );
    const onBuiltin = db.add(Obj.make(Trigger, { operation: Ref.fromURI(Double.meta.key) }));
    const onStored = db.add(Obj.make(Trigger, { operation: Ref.make(script) }));
    await db.flush();

    expect(onBuiltin.operation.target).toBe(Double);
    expect(onStored.operation.target).toBe(script);
    // One code path for the dispatcher: load the ref, get an operation.
    for (const trigger of [onBuiltin, onStored]) {
      const operation = await trigger.operation.load();
      expect(Operation.isDefinition(operation)).toBe(true);
      expect(Operation.isOperationDefinition(operation)).toBe(true);
    }
  });

  test('a ref made from a declaration names its key and leaves it out of the space', async ({ expect }) => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([Operation.Definition, Trigger, Double]);

    const ref = Ref.make(Double);
    expect(ref.uri).toBe(Double.meta.key);
    const trigger = db.add(Obj.make(Trigger, { operation: ref }));
    await db.flush();

    expect(Entity.getDatabase(Double)).toBeUndefined();
    expect(trigger.operation.uri).toBe(Double.meta.key);
    expect(trigger.operation.target).toBe(Double);
  });

  test('a stored script operation holds its own body', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Operation.Definition, Text.Text] });
    const db = await peer.createDatabase();
    const source = db.add(Text.make({ content: 'export default () => 42;' }));
    const { id } = db.add(
      Operation.makeScript({
        meta: { key: DXN.make('org.example.operation.answer'), version: '0.0.1', name: 'Answer' },
        source: Operation.scriptRef(Ref.make(source)),
        output: Schema.Number,
      }),
    );
    await db.flush();
    await peer.reload();

    const reopened = await peer.openLastDatabase();
    const [operation] = await reopened.query(Filter.type(Operation.Definition)).run();
    expect(operation.id).toBe(id);
    expect(Operation.isDefinition(operation)).toBe(true);
    expect(Operation.isScript(operation)).toBe(true);
    expect(operation.meta.key).toEqual(DXN.make('org.example.operation.answer'));
    expect(operation.meta.version).toBe('0.0.1');
    // The live schemas are rebuilt from the stored JSON Schema.
    expect(Schema.is(operation.output)(42)).toBe(true);
    expect(Schema.is(operation.output)('42')).toBe(false);
    const body = operation.body?.source;
    const text = body?._tag === 'object' ? await body.text.load() : undefined;
    expect(Obj.instanceOf(Text.Text, text) && text.content).toBe('export default () => 42;');
  });

  test('a handler is found for a stored operation by its key', async ({ expect }) => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([Operation.Definition]);
    // A copy of a built-in operation stored in the space.
    const stored = db.add(
      Operation.make({
        meta: { key: Double.meta.key, version: '0.1.0', name: 'Double' },
        input: Double.input,
        output: Double.output,
      }),
    );
    await db.flush();

    const handlers = OperationHandlerSet.make(DoubleHandler);
    const handler = await EffectEx.runPromise(OperationHandlerSet.getHandler(handlers, stored));
    expect(await run(handler.handler({ value: 2 }))).toEqual({ value: 4 });
  });

  test('space and registry operations come back from one query', async ({ expect }) => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([Operation.Definition, Double]);
    db.add(
      Operation.makeScript({
        meta: { key: DXN.make('org.example.operation.report') },
        source: Operation.inlineScript('print(1)'),
      }),
    );
    await db.flush({ indexes: true });

    const operations = await db
      .query(Query.select(Filter.type(Operation.Definition)).from(Scope.space(), Scope.registry()))
      .run();
    expect(operations.map((operation) => operation.meta.key.toString()).sort()).toEqual([
      'dxn:org.example.operation.double',
      'dxn:org.example.operation.report',
    ]);
    expect(operations.every(Operation.isDefinition)).toBe(true);
  });
});
