//
// Copyright 2026 DXOS.org
//

import { afterEach, beforeEach, describe, test } from 'vitest';

import { Trigger } from '@dxos/async';
import { Obj, Relation } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { TestSchema } from '@dxos/echo/testing';
import { EFK } from '@dxos/keys';

import { SpaceGraphModel } from './space-graph.ts';

describe('SpaceGraphModel', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  test('leaves out a relation that ends on a row of a mounted source', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [TestSchema.Person, TestSchema.HasManager] });
    const db = await peer.createDatabase();
    const alice = db.add(Obj.make(TestSchema.Person, { name: 'Alice' }));
    const bob = db.add(Obj.make(TestSchema.Person, { name: 'Bob' }));
    const inside = db.add(Relation.make(TestSchema.HasManager, { [Relation.Source]: alice, [Relation.Target]: bob }));
    await db.flush();

    const address = EFK.make({ spaceId: db.spaceId, mount: 'crm', id: 'organizations/12' });
    const row = await Obj.fromJSON(Obj.toJSON(Obj.make(TestSchema.Person, { name: 'Row' })), { uri: address });
    const outside = Relation.make(TestSchema.HasManager, {
      [Relation.Source]: Obj.make(TestSchema.Person, { name: 'Carol' }),
      [Relation.Target]: row,
    });
    expect(Relation.getTargetURI(outside)).toBe(address);

    const model = new SpaceGraphModel().setItems([outside]);
    const built = new Trigger();
    const unsubscribe = model.subscribe(() => {
      if (model.nodes.length === 2 && model.edges.length > 0) {
        built.wake();
      }
    });
    await model.open(db);
    await built.wait({ timeout: 2_000 });

    expect(model.edges.map(({ id, source, target }) => ({ id, source, target }))).toEqual([
      { id: inside.id, source: alice.id, target: bob.id },
    ]);
    unsubscribe();
    await model.close();
  });
});
