//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Obj, Ref, Relation } from '@dxos/echo';
import { TestSchema } from '@dxos/echo/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { EFK } from '@dxos/keys';

import { type EchoDatabase } from './proxy-db/index.ts';
import { EchoTestBuilder } from './testing/index.ts';

describe('echo-fk address in the document', () => {
  let builder: EchoTestBuilder;
  let db: EchoDatabase;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
    ({ db } = await builder.createDatabase({
      types: [TestSchema.Person, TestSchema.Task, TestSchema.HasManager],
    }));
  });

  afterEach(async () => {
    await builder.close();
  });

  const makeRow = (name: string, id: string) => {
    const address = EFK.make({ spaceId: db.spaceId, mount: 'crm', id });
    return Obj.fromJSON(Obj.toJSON(Obj.make(TestSchema.Person, { name })), { uri: address });
  };

  test('a relation stores the address of an endpoint that carries one', async ({ expect }) => {
    const row = await makeRow('Row', 'organizations/12');
    const alice = db.add(Obj.make(TestSchema.Person, { name: 'Alice' }));
    const relation = db.add(Relation.make(TestSchema.HasManager, { [Relation.Source]: alice, [Relation.Target]: row }));

    expect(Relation.getTargetURI(relation)).toBe(`echo-fk:${db.spaceId}:crm:organizations%2F12`);
    expect(Relation.toJSON(relation)['@relationTarget']).toBe(Relation.getTargetURI(relation));
    expect(db.getObjectById(row.id)).toBeUndefined();
  });

  test('a relation stores the address of a source that carries one', async ({ expect }) => {
    const row = await makeRow('Row', 'organizations/12');
    const alice = db.add(Obj.make(TestSchema.Person, { name: 'Alice' }));
    const relation = db.add(Relation.make(TestSchema.HasManager, { [Relation.Source]: row, [Relation.Target]: alice }));

    expect(Relation.getSourceURI(relation)).toBe(Obj.getURI(row));
    expect(Relation.toJSON(relation)['@relationSource']).toBe(Obj.getURI(row));
    expect(db.getObjectById(row.id)).toBeUndefined();
  });

  test('a ref field stores the address its target carries', async ({ expect }) => {
    const row = await makeRow('Row', 'organizations/12');
    const created = db.add(Obj.make(TestSchema.Task, { title: 'Created', assignee: Ref.make(row) }));
    const updated = db.add(Obj.make(TestSchema.Task, { title: 'Updated' }));
    Obj.update(updated, (updated) => {
      updated.assignee = Ref.make(row);
    });

    expect(created.assignee?.uri).toBe(Obj.getURI(row));
    expect(updated.assignee?.uri).toBe(Obj.getURI(row));
    expect(db.getObjectById(row.id)).toBeUndefined();
  });

  test('a migration reads the address an endpoint is stored by', async ({ expect }) => {
    const row = await makeRow('Row', 'organizations/12');
    const alice = db.add(Obj.make(TestSchema.Person, { name: 'Alice' }));
    const relation = db.add(Relation.make(TestSchema.HasManager, { [Relation.Source]: alice, [Relation.Target]: row }));
    await db.flush();

    const transaction = await db.beginMigration({ root: 'update' });
    const json = Option.getOrThrow(await EffectEx.runPromise(transaction.get(relation.id)));
    expect(json['@relationTarget']).toBe(`echo-fk:${db.spaceId}:crm:organizations%2F12`);
    expect(json['@relationSource']).toBe(Relation.toJSON(relation)['@relationSource']);
  });
});
