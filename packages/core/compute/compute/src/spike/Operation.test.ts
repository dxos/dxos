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

// The spike sits beside the module it replaces, so the two cannot share the name.
// eslint-disable-next-line @dxos/rules/import-as-namespace
import * as Legacy from '../Operation.ts';
import * as OperationHandlerSet from '../OperationHandlerSet.ts';
import * as Operation from './Operation.ts';

/** What `Trigger` becomes: it refs an operation, whichever way that operation is defined. */
class Trigger extends Type.makeObject<Trigger>(DXN.make('org.example.type.spikeTrigger', '0.1.0'))(
  Schema.Struct({
    operation: Ref.Ref(Operation.Operation),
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
const run = <A>(effect: Effect.Effect<A, unknown, Legacy.Service>): Promise<A> =>
  EffectEx.runPromise(
    effect.pipe(
      Effect.provideService(
        Legacy.Service,
        Legacy.Service.of({
          invoke: () => Effect.die('not available'),
          schedule: () => Effect.die('not available'),
          invokePromise: () => Promise.reject(new Error('not available')),
        }),
      ),
      Effect.orDie,
    ),
  );

describe('operation as an ECHO entity (spike)', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  test('a declared operation is an entity and still a definition', ({ expect }) => {
    expect(Entity.isEntity(Double)).toBe(true);
    expect(Operation.isOperation(Double)).toBe(true);
    expect(Double[Entity.KindId]).toBe('operation');
    expect(Obj.isObject(Double)).toBe(false);
    expect(Relation.isRelation(Double)).toBe(false);

    // Everything that takes today's `Operation.Definition` takes it unchanged.
    expect(Legacy.isOperationDefinition(Double)).toBe(true);
    expect(Double.meta.key).toEqual(DXN.make('org.example.operation.double'));
    expect(Double.meta.name).toBe('Double');
    expect(Legacy.toolName(Double)).toBe('org-example-operation-double');
    // The schemas are the ones written in code, not a JSON Schema round trip.
    expect(Schema.is(Double.input)({ value: 1 })).toBe(true);
    expect(Double.inputSchema).toMatchObject({ type: 'object' });

    // Binding a handler keeps the identity: same key, same id, a new value.
    expect(Operation.hasHandler(Double)).toBe(false);
    expect(Operation.hasHandler(DoubleHandler)).toBe(true);
    expect(DoubleHandler.id).toBe(Double.id);
    expect(DoubleHandler).not.toBe(Double);
  });

  test('the registry holds the operation itself, so a query returns something that runs', async ({ expect }) => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([Operation.Operation, DoubleHandler]);

    const [found] = await db.query(Query.select(Filter.type(Operation.Operation)).from(Scope.registry())).run();
    // No `deserialize`, and no second lookup of the handler by key.
    expect(found).toBe(DoubleHandler);
    expect(await run(found.handler!({ value: 21 }))).toEqual({ value: 42 });

    const byKey = await db
      .query(
        Query.select(Filter.and(Filter.type(Operation.Operation), Filter.key('org.example.operation.double'))).from(
          Scope.registry(),
        ),
      )
      .run();
    expect(byKey).toEqual([DoubleHandler]);
  });

  test('a trigger refs an operation in the registry by key and one in the space by id', async ({ expect }) => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([Operation.Operation, Trigger, DoubleHandler]);

    const script = db.add(
      Operation.makeScript({
        meta: { key: DXN.make('org.example.operation.report'), name: 'Report' },
        source: 'print(input.value)',
        dialect: 'effect',
      }),
    );
    const onBuiltin = db.add(Obj.make(Trigger, { operation: Ref.fromURI(Double.meta.key) }));
    const onStored = db.add(Obj.make(Trigger, { operation: Ref.make(script) }));
    await db.flush();

    expect(onBuiltin.operation.target).toBe(DoubleHandler);
    expect(onStored.operation.target).toBe(script);
    // One code path for the dispatcher: load the ref, get an operation.
    for (const trigger of [onBuiltin, onStored]) {
      const operation = await trigger.operation.load();
      expect(Operation.isOperation(operation)).toBe(true);
      expect(Legacy.isOperationDefinition(operation)).toBe(true);
    }
  });

  test('a stored script operation replaces the Script object and its function record', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Operation.Operation, Text.Text] });
    const db = await peer.createDatabase();
    const source = db.add(Text.make({ content: 'export default () => 42;' }));
    const { id } = db.add(
      Operation.makeScript({
        meta: { key: DXN.make('org.example.operation.answer'), version: '0.0.1', name: 'Answer' },
        source: Ref.make(source),
        output: Schema.Number,
      }),
    );
    await db.flush();
    await peer.reload();

    const reopened = await peer.openLastDatabase();
    const [operation] = await reopened.query(Filter.type(Operation.Operation)).run();
    expect(operation.id).toBe(id);
    expect(Operation.isOperation(operation)).toBe(true);
    expect(Operation.isScript(operation)).toBe(true);
    expect(operation.meta.key).toEqual(DXN.make('org.example.operation.answer'));
    expect(operation.meta.version).toBe('0.0.1');
    // The live schemas are rebuilt from the stored JSON Schema.
    expect(Schema.is(operation.output)(42)).toBe(true);
    expect(Schema.is(operation.output)('42')).toBe(false);
    expect(Operation.hasHandler(operation)).toBe(false);
    const text = await (operation.body?.kind === 'script' ? operation.body.source : undefined)?.load();
    expect(text?.content).toBe('export default () => 42;');
  });

  test('a handler is found for a stored operation by its key', async ({ expect }) => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([Operation.Operation]);
    // A copy of a built-in operation in the space, as `db.add(Operation.serialize(Def))` makes today.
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
    graph.registry.add([Operation.Operation, DoubleHandler]);
    db.add(Operation.makeScript({ meta: { key: DXN.make('org.example.operation.report') }, source: 'print(1)' }));
    await db.flush({ indexes: true });

    const operations = await db
      .query(Query.select(Filter.type(Operation.Operation)).from(Scope.space(), Scope.registry()))
      .run();
    expect(operations.map((operation) => operation.meta.key.toString()).sort()).toEqual([
      'dxn:org.example.operation.double',
      'dxn:org.example.operation.report',
    ]);
    expect(operations.every(Operation.isOperation)).toBe(true);
  });
});
