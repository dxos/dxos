//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { EFK, SpaceId } from '@dxos/keys';

import * as Entity from './Entity.ts';
import { SnapshotKindId } from './internal/index.ts';
import * as Obj from './Obj.ts';
import * as Relation from './Relation.ts';
import { TestSchema } from './testing/index.ts';

describe('Relation', () => {
  test('a relation can end on an object that carries an echo-fk address', async ({ expect }) => {
    const address = EFK.make({ spaceId: SpaceId.random(), mount: 'crm', id: 'organizations/12' });
    const row = await Obj.fromJSON(Obj.toJSON(Obj.make(TestSchema.Person, { name: 'Row' })), { uri: address });
    const relation = Relation.make(TestSchema.HasManager, {
      [Relation.Source]: Obj.make(TestSchema.Person, { name: 'Alice' }),
      [Relation.Target]: row,
    });

    expect(Obj.getURI(row)).toBe(address);
    expect(Obj.getURI(row, { prefer: 'relative' })).toBe(address);
    expect(Obj.getURI(row, { prefer: 'absolute' })).toBe(address);
    expect(Relation.getTargetURI(relation)).toBe(address);
    expect(Relation.getTarget(relation)).toBe(row);
    expect(Relation.toJSON(relation)['@relationTarget']).toBe(address);
  });

  test('an echo-fk address wins over a registry key', async ({ expect }) => {
    const address = EFK.make({ spaceId: SpaceId.random(), mount: 'crm', id: 'organizations/12' });
    const keyed = Obj.make(TestSchema.Person, { [Obj.Meta]: { key: 'com.example.person.row' }, name: 'Row' });
    const row = await Obj.fromJSON(Obj.toJSON(keyed), { uri: address });

    expect(Obj.getURI(keyed, { prefer: 'named' })).toBe('dxn:com.example.person.row');
    expect(Obj.getURI(row, { prefer: 'named' })).toBe(address);
  });

  describe('Snapshot', () => {
    test('getSnapshot returns an immutable snapshot with SnapshotKindId', ({ expect }) => {
      const obj1 = Obj.make(TestSchema.Person, { name: 'Alice' });
      const obj2 = Obj.make(TestSchema.Person, { name: 'Bob' });
      const rel = Relation.make(TestSchema.HasManager, {
        [Relation.Source]: obj1,
        [Relation.Target]: obj2,
      });
      const snapshot = Relation.getSnapshot(rel);

      // Snapshot has SnapshotKindId, not KindId.
      expect(snapshot[SnapshotKindId]).toBe(Entity.Kind.Relation);
      expect((snapshot as any)[Entity.KindId]).toBeUndefined();

      expect(Relation.isSnapshot(snapshot)).toBe(true);
      expect(Obj.isSnapshot(snapshot)).toBe(false);

      expect(Relation.getSource(snapshot)).toEqual(obj1);
      expect(Relation.getTarget(snapshot)).toEqual(obj2);

      // Snapshot has same id.
      expect(snapshot.id).toBe(rel.id);
    });

    test('read-only helpers work with both reactive and snapshot', ({ expect }) => {
      const obj1 = Obj.make(TestSchema.Person, { name: 'Alice' });
      const obj2 = Obj.make(TestSchema.Person, { name: 'Bob' });
      const rel = Relation.make(TestSchema.HasManager, {
        [Relation.Source]: obj1,
        [Relation.Target]: obj2,
      });
      const snapshot = Relation.getSnapshot(rel);

      // getSourceURI - works with both.
      expect(Relation.getSourceURI(rel)).toBeDefined();
      expect(Relation.getSourceURI(snapshot)).toBeDefined();

      // getTargetURI - works with both.
      expect(Relation.getTargetURI(rel)).toBeDefined();
      expect(Relation.getTargetURI(snapshot)).toBeDefined();

      // getSource - works with both.
      expect(Relation.getSource(rel)).toBeDefined();
      expect(Relation.getSource(snapshot)).toBeDefined();

      // getTarget - works with both.
      expect(Relation.getTarget(rel)).toBeDefined();
      expect(Relation.getTarget(snapshot)).toBeDefined();

      // getDXN - works with both.
      expect(Relation.getURI(rel)).toBeDefined();
      expect(Relation.getURI(snapshot)).toBeDefined();

      // getTypename - works with both.
      expect(Relation.getTypename(rel)).toBe('com.example.type.hasManager');
      expect(Relation.getTypename(snapshot)).toBe('com.example.type.hasManager');

      // getMeta - works with both.
      expect(Relation.getMeta(rel)).toBeDefined();
      expect(Relation.getMeta(snapshot)).toBeDefined();

      // isDeleted - works with both.
      expect(Relation.isDeleted(rel)).toBe(false);
      expect(Relation.isDeleted(snapshot)).toBe(false);

      // version - works with both.
      expect(Relation.version(rel)).toBeDefined();
      expect(Relation.version(snapshot)).toBeDefined();

      // toJSON - works with both.
      expect(Relation.toJSON(rel)).toBeDefined();
      expect(Relation.toJSON(snapshot)).toBeDefined();
    });
  });
});
