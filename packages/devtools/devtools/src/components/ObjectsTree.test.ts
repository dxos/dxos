//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Atom from 'effect/reactivity/Atom';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Annotation, Database, DXN, Entity, Feed, Obj, Ref, Relation, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { EID, SpaceId } from '@dxos/keys';
import { TestSchema } from '@dxos/schema/testing';

import { ObjectsTreeModel } from './ObjectsTree.tsx';

const WorksAt = Type.makeRelation(DXN.make('com.example.test.worksAt', '0.1.0'))({
  source: TestSchema.Person,
  target: TestSchema.Organization,
})(Schema.Struct({}));

class Note extends Type.makeObject<Note>(DXN.make('com.example.test.note', '0.1.0'))(
  Schema.Struct({
    title: Schema.String,
    token: Schema.optional(Schema.String),
    place: Schema.optional(Schema.Struct({ city: Schema.String })),
    links: Schema.Array(Ref.Ref(Obj.Unknown)),
  }).pipe(Annotation.LabelAnnotation.set(['title'])),
) {}

/** Shaped like a chat message, whose text is in its blocks. */
class Post extends Type.makeObject<Post>(DXN.make('com.example.test.post', '0.1.0'))(
  Schema.Struct({ blocks: Schema.Array(Schema.Struct({ text: Schema.String })) }),
) {}

/** Has a property under the name the tree gives the link to a parent. */
class Bracketed extends Type.makeObject<Bracketed>(DXN.make('com.example.test.bracketed', '0.1.0'))(
  Schema.Struct({ '(parent)': Schema.String }),
) {}

class Credential extends Type.makeObject<Credential>(DXN.make('com.example.test.credential', '0.1.0'))(
  Schema.Struct({ token: Schema.String }).pipe(Annotation.LabelAnnotation.set(['token'])),
) {}

const ROOT = 'objects';
const PERSONS = 500;
const ORGANIZATIONS = 10;
/** Persons with a relation; kept below `PERSONS` because seeding every entity through the test host dominates the run. */
const EMPLOYED = 200;
/** Mirrors the model's page size, which the first page fills. */
const PAGE_SIZE = 100;

/**
 * Counts the queries that hold at least one subscriber — what the worker's QueryService keeps live.
 * A proxy rather than a spy on `db.query`: the model takes the database by reference, and results are
 * shared per query, so a result is counted once however many atoms subscribe to it.
 */
const trackLiveQueries = (db: Database.Database) => {
  const subscribers = new Map<object, number>();
  const wrapped = new WeakSet<object>();
  const proxy = new Proxy(db, {
    get: (target, property) => {
      if (property !== 'query') {
        return Reflect.get(target, property, target);
      }

      return (...args: unknown[]) => {
        const result = Reflect.apply(target.query, target, args);
        if (!wrapped.has(result)) {
          wrapped.add(result);
          const subscribe = result.subscribe.bind(result);
          result.subscribe = (...subscribeArgs: unknown[]) => {
            subscribers.set(result, (subscribers.get(result) ?? 0) + 1);
            const unsubscribe = subscribe(...subscribeArgs);
            return () => {
              subscribers.set(result, (subscribers.get(result) ?? 1) - 1);
              unsubscribe();
            };
          };
        }
        return result;
      };
    },
  });

  return { db: proxy, live: () => [...subscribers.values()].filter((count) => count > 0).length };
};

/** The rows `Tree` mounts: every visible id's item and props, recursing only into open branches. */
const walk = (model: ObjectsTreeModel) => {
  const tree = model.treeModel;
  return Atom.make((get) => {
    const rows: string[] = [];
    const visit = (parentId: string | undefined, parentPath: string[]) => {
      for (const id of get(tree.childIds(parentId))) {
        if (parentPath.includes(id) || !get(tree.item(id))) {
          continue;
        }
        const path = [...parentPath, id];
        const props = get(tree.itemProps(path));
        rows.push(id);
        if (props.parentOf !== undefined && get(tree.itemOpen(path))) {
          visit(id, path);
        }
      }
    };
    visit(undefined, [ROOT]);
    return rows;
  });
};

describe('ObjectsTreeModel', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  test('live queries follow what is on screen, not the size of the space', { timeout: 180_000 }, async ({ expect }) => {
    const { db: database, graph } = await builder.createDatabase();
    graph.registry.add([TestSchema.Person, TestSchema.Organization, WorksAt]);
    const organizations = Array.from({ length: ORGANIZATIONS }, (_, index) =>
      database.add(Obj.make(TestSchema.Organization, { name: `Organization ${index}` })),
    );
    for (let index = 0; index < PERSONS; index++) {
      const person = database.add(Obj.make(TestSchema.Person, { name: `Person ${index}` }));
      if (index < EMPLOYED) {
        database.add(
          Relation.make(WorksAt, {
            [Relation.Source]: person,
            [Relation.Target]: organizations[index % ORGANIZATIONS],
          }),
        );
      }
    }
    await database.flush();

    const { db, live } = trackLiveQueries(database);
    const model = new ObjectsTreeModel(db, null, () => {});
    const registry = Registry.make();
    const rows = walk(model);
    // `immediate` builds the walk now, as `Tree` does on mount; a lazy subscription would hold no queries until read.
    const unsubscribe = registry.subscribe(rows, () => {}, { immediate: true });
    const topLevel = () => registry.get(model.treeModel.childIds());

    // One page of the top level is listed, from one query, however large the space.
    await expect.poll(() => topLevel().length, { timeout: 30_000 }).toBe(PAGE_SIZE);
    const firstPage = topLevel().length;
    expect(live()).toBe(1);

    // An open entity holds one query for its links; the group they are listed in adds none.
    const organization = organizations[0].id;
    const relations = `${organization}/:relations`;
    model.setOpen(registry, [ROOT, organization], true);
    await expect
      .poll(() => registry.get(model.treeModel.item(relations))?.count, { timeout: 30_000 })
      .toBe(EMPLOYED / ORGANIZATIONS);
    expect(live()).toBe(2);
    const opened = registry.get(rows).length;
    model.setOpen(registry, [ROOT, organization, relations], true);
    await expect.poll(() => registry.get(rows).length).toBe(opened + EMPLOYED / ORGANIZATIONS);
    expect(live()).toBe(2);

    // Closing the entity releases what it held.
    model.setOpen(registry, [ROOT, organization], false);
    await expect.poll(() => live()).toBe(1);

    // Reaching the end of the loaded rows asks for the next page rather than a query per row.
    const hide = model.show(registry, topLevel()[firstPage - 1]);
    await expect.poll(() => topLevel().length, { timeout: 30_000 }).toBeGreaterThan(firstPage);
    expect(live()).toBe(1);
    hide();

    unsubscribe();
    model.dispose();
    registry.dispose();
    await expect.poll(() => live()).toBe(0);
  });

  describe('rows', () => {
    const setup = async () => {
      const { db, graph } = await builder.createDatabase({
        types: [Bracketed, Credential, Feed.Feed, Note, Post, TestSchema.Person, WorksAt],
      });
      graph.registry.add([TestSchema.Organization]);
      const model = new ObjectsTreeModel(db, null, () => {});
      const registry = Registry.make();
      registry.subscribe(walk(model), () => {}, { immediate: true });
      const open = (id: string) => model.setOpen(registry, [ROOT, id], true);
      /** Name and shown value of each row directly under `id`. */
      const rows = (id: string) =>
        registry.get(model.treeModel.childIds(id)).map((child) => {
          const item = registry.get(model.treeModel.item(child));
          return [item?.name, item?.entity ? Entity.getLabel(item.entity) : item?.value];
        });
      return { db, model, registry, open, rows };
    };

    test('properties are listed by name, and structs and arrays open to their contents', async ({ expect }) => {
      const { db, open, rows } = await setup();
      const note = db.add(Obj.make(Note, { title: 'Plan', token: 'abc', place: { city: 'Oslo' }, links: [] }));
      await expect.poll(() => rows(ROOT).length).toBe(1);
      expect(rows(note.id)).toEqual([]);

      open(note.id);
      const listed = Object.fromEntries(rows(note.id));
      expect(listed).toMatchObject({ id: note.id, title: 'Plan', place: { city: 'Oslo' }, links: [] });
      expect(listed.token).toBe('[redacted]');
      open(`${note.id}/place`);
      expect(rows(`${note.id}/place`)).toEqual([['city', 'Oslo']]);
    });

    test('a reference opens in place to its target, one level at a time around a cycle', async ({ expect }) => {
      const { db, open, rows } = await setup();
      const first = db.add(Obj.make(Note, { title: 'First', links: [] }));
      const second = db.add(Obj.make(Note, { title: 'Second', links: [Ref.make(first)] }));
      Obj.update(first, (first) => {
        first.links = [Ref.make(second)];
      });

      const links = [`${first.id}/links`, `${first.id}/links/0/links`, `${first.id}/links/0/links/0/links`];
      await expect.poll(() => rows(ROOT).length).toBe(2);
      open(first.id);
      open(links[0]);
      await expect.poll(() => rows(links[0])).toEqual([['0', 'Second']]);
      expect(rows(`${links[0]}/0`)).toEqual([]);
      open(`${links[0]}/0`);
      open(links[1]);
      await expect.poll(() => rows(links[1])).toEqual([['0', 'First']]);
      open(`${links[1]}/0`);
      open(links[2]);
      await expect.poll(() => rows(links[2])).toEqual([['0', 'Second']]);
    });

    test('links that are not properties are listed in groups', async ({ expect }) => {
      const { db, model, registry, open, rows } = await setup();
      const parent = db.add(Obj.make(Note, { title: 'Parent', links: [] }));
      const child = db.add(Obj.make(Note, { [Obj.Parent]: parent, title: 'Child', links: [] }));
      const person = db.add(Obj.make(TestSchema.Person, { name: 'Alice' }));
      const organization = db.add(Obj.make(TestSchema.Organization, { name: 'DXOS' }));
      const relation = db.add(Relation.make(WorksAt, { [Relation.Source]: person, [Relation.Target]: organization }));

      open(parent.id);
      const children = `${parent.id}/:children`;
      await expect.poll(() => registry.get(model.treeModel.item(children))?.count).toBe(1);
      open(children);
      expect(rows(children)).toEqual([[undefined, 'Child']]);
      open(`${children}/${child.id}`);
      await expect.poll(() => rows(`${children}/${child.id}`)).toContainEqual(['(parent)', 'Parent']);

      for (const [id, direction] of [
        [person.id, 'outgoing'],
        [organization.id, 'incoming'],
      ]) {
        open(id);
        open(`${id}/:relations`);
        const row = `${id}/:relations/${relation.id}`;
        await expect.poll(() => registry.get(model.treeModel.item(row))?.direction).toBe(direction);
        open(row);
        await expect.poll(() => rows(row)).toContainEqual(['(source)', 'Alice']);
        expect(rows(row)).toContainEqual(['(target)', 'DXOS']);
      }
    });

    test('the messages of a feed are read once their group is opened', async ({ expect }) => {
      const { db, model, registry, open, rows } = await setup();
      const feed = db.add(Feed.make({ name: 'chat' }));
      await db.flush();
      await EffectEx.runPromise(
        Feed.append(feed, [
          Obj.make(Post, { blocks: [{ text: 'Hello' }] }),
          Obj.make(Post, { blocks: [{ text: 'there,' }, { text: 'Alice' }] }),
        ]).pipe(Effect.provide(Database.layer(db))),
      );

      open(feed.id);
      const messages = `${feed.id}/:messages`;
      const names = () => rows(feed.id).map(([name]) => name);
      await expect.poll(() => registry.get(model.treeModel.item(messages))?.kind).toBe('group');
      expect(names()).toEqual(['id', '@meta', 'name', '(messages)']);
      expect(registry.get(model.treeModel.childIds(messages))).toEqual([]);
      open(messages);
      const labels = () =>
        registry
          .get(model.treeModel.childIds(messages))
          .map((id) => registry.get(model.treeModel.itemProps([ROOT, id])).label);
      await expect.poll(labels).toEqual(['Hello', 'there, Alice']);
    });

    test('a property named like a link keeps its own row', async ({ expect }) => {
      const { db, open, rows } = await setup();
      const parent = db.add(Obj.make(Note, { title: 'Parent', links: [] }));
      const child = db.add(Obj.make(Bracketed, { [Obj.Parent]: parent, '(parent)': 'own value' }));
      const children = `${parent.id}/:children`;
      open(parent.id);
      open(children);
      open(`${children}/${child.id}`);
      await expect.poll(() => rows(`${children}/${child.id}`)).toContainEqual(['(parent)', 'Parent']);
      expect(rows(`${children}/${child.id}`)).toContainEqual(['(parent)', 'own value']);
    });

    test('an object with no label is found by its type', async ({ expect }) => {
      const { db, model, registry, rows } = await setup();
      db.add(Obj.make(Note, { title: 'Plan', links: [] }));
      const post = db.add(Obj.make(Post, { blocks: [] }));
      await expect.poll(() => rows(ROOT).length).toBe(2);
      registry.set(model.filter, 'test.post');
      expect(registry.get(model.treeModel.childIds())).toEqual([post.id]);
      registry.set(model.filter, 'test.note');
      expect(registry.get(model.treeModel.childIds())).toEqual([]);
    });

    test('a secret is redacted where it is the label', async ({ expect }) => {
      const { db, model, registry, rows } = await setup();
      const credential = db.add(Obj.make(Credential, { token: 'abc' }));
      await expect.poll(() => rows(ROOT).length).toBe(1);
      expect(registry.get(model.treeModel.itemProps([ROOT, credential.id])).label).toBe('[redacted]');
      registry.set(model.filter, 'abc');
      expect(registry.get(model.treeModel.childIds())).toEqual([]);
    });

    test('a reference into another space is not taken for the object with the same id here', async ({ expect }) => {
      const { db, model, registry, open, rows } = await setup();
      const local = db.add(Obj.make(Note, { title: 'Local', links: [] }));
      const elsewhere = EID.make({ spaceId: SpaceId.random(), entityId: local.id });
      const own = EID.make({ spaceId: db.spaceId, entityId: local.id });
      const note = db.add(Obj.make(Note, { title: 'Plan', links: [Ref.fromURI(elsewhere), Ref.fromURI(own)] }));
      open(note.id);
      open(`${note.id}/links`);
      await expect.poll(() => rows(`${note.id}/links`)[1]).toEqual(['1', 'Local']);
      const item = registry.get(model.treeModel.item(`${note.id}/links/0`));
      expect(item?.kind).toBe('ref');
      expect(item?.entity).toBeUndefined();
    });
  });
});
