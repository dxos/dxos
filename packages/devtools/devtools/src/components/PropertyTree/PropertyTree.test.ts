//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Annotation, Database, DXN, Feed, Obj, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';

import { PropertyTreeModel } from './PropertyTree.tsx';

class Credential extends Type.makeObject<Credential>(DXN.make('com.example.test.credential', '0.1.0'))(
  Schema.Struct({ token: Schema.String }).pipe(Annotation.LabelAnnotation.set(['token'])),
) {}

describe('PropertyTreeModel', () => {
  let builder: EchoTestBuilder;
  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });
  afterEach(async () => {
    await builder.close();
  });

  test('a reference to a feed item opens to it, with its secrets redacted', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types: [Credential, Feed.Feed] });
    const feed = db.add(Feed.make({ name: 'log' }));
    const item = Obj.make(Credential, { token: 'abc' });
    await db.flush();
    await EffectEx.runPromise(Feed.append(feed, [item]).pipe(Effect.provide(Database.layer(db))));
    const model = new PropertyTreeModel({ token: 'def', link: { '/': Obj.getURI(item).toString() } }, db);
    const registry = Registry.make();
    const { treeModel } = model;

    expect(registry.get(treeModel.item('root/token'))?.value).toBe('[redacted]');
    const unsubscribe = registry.subscribe(model.target('root/link'), () => {});
    await expect.poll(() => registry.get(model.target('root/link'))?.label).toBe('[redacted]');
    registry.set(model.open('root/link'), true);
    expect(registry.get(treeModel.item('root/link/token'))?.value).toBe('[redacted]');
    unsubscribe();
    registry.dispose();
  });
});
