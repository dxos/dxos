//
// Copyright 2025 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, expect, onTestFinished, test } from 'vitest';

import { Query as EchoQuery, Filter, Scope, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { DXN, EID, EntityId } from '@dxos/keys';

import * as Query from './Query.ts';

const TestType = Type.makeObject(DXN.make('com.example.type.test', '0.1.0'))(Schema.Struct({ name: Schema.String }));

describe('resolveSchemaWithRegistry', () => {
  test('finds the type of a query that reads from a feed', async () => {
    const builder = await new EchoTestBuilder().open();
    onTestFinished(async () => {
      await builder.close();
    });
    const { db } = await builder.createDatabase({ types: [TestType] });

    const query = EchoQuery.select(Filter.type(TestType)).from([Scope.feed(EID.make({ entityId: EntityId.random() }))]);
    const type = await Query.resolveSchemaWithRegistry(db, query.ast);
    expect(type && Type.getTypename(type)).toBe(Type.getTypename(TestType));
  });
});

describe('evalQuery', () => {
  test('should evaluate a query string', () => {
    const query = Query.evalQuery('Query.select(Filter.type(Person.Person))');
    expect(query.ast).toMatchInlineSnapshot(`
      {
        "filter": {
          "id": undefined,
          "props": {},
          "type": "object",
          "typename": "dxn:org.dxos.type.person:0.1.0",
        },
        "type": "select",
      }
    `);
  });
});
