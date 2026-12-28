//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as SqlClient from 'effect/sql/SqlClient';

import { ATTR_TYPE } from '@dxos/echo/internal';
import { DXN, EFK, EID, EntityId, SpaceId, URI } from '@dxos/keys';

import { TestSqliteLayer as TestLayer } from '../testing/index.ts';
import { EntityMetaIndex } from './entity-meta-index.ts';
import type { IndexerObject } from './interface.ts';
import { ReverseRefIndex } from './reverse-ref-index.ts';

const TYPE_PERSON = DXN.make('com.example.type.person', '0.1.0');
const TYPE_EXAMPLE = DXN.make('com.example.type.example', '0.1.0');

describe('ReverseRefIndex', () => {
  it.effect('should store and query reverse references', () =>
    Effect.gen(function* () {
      const reverseRefIndex = new ReverseRefIndex(yield* SqlClient.SqlClient);
      yield* reverseRefIndex.migrate();

      const spaceId = SpaceId.random();
      const sourceObjectId = EntityId.random();
      const targetObjectId = EntityId.random();
      const targetDXN = EID.make({ entityId: targetObjectId });

      const sourceObject: IndexerObject = {
        spaceId,
        queueId: EntityId.random(),
        queueNamespace: 'data',
        documentId: null,
        recordId: 1,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: sourceObjectId,
          [ATTR_TYPE]: TYPE_PERSON,
          contact: { '/': targetDXN },
        },
      };

      yield* reverseRefIndex.update([sourceObject]);

      const results = yield* reverseRefIndex.query({ targetDXN: targetDXN });
      expect(results.length).toBe(1);
      expect(results[0].targetDXN).toBe(targetDXN);
      expect(results[0].propPath).toBe('contact');
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('keeps a ref whose address is echo-fk, matching that spelling only', () =>
    Effect.gen(function* () {
      const reverseRefIndex = new ReverseRefIndex(yield* SqlClient.SqlClient);
      yield* reverseRefIndex.migrate();

      const spaceId = SpaceId.random();
      const address = EFK.make({ spaceId, mount: 'crm', id: 'organizations/12' });
      yield* reverseRefIndex.update([
        {
          spaceId,
          queueId: null,
          queueNamespace: null,
          documentId: 'doc',
          recordId: 1,
          createdAt: null,
          updatedAt: Date.now(),
          data: {
            id: EntityId.random(),
            [ATTR_TYPE]: TYPE_PERSON,
            contact: { '/': address },
          },
        },
      ]);

      const results = yield* reverseRefIndex.query({ targetDXN: address });
      expect(results.map((_) => _.targetDXN)).toEqual([address]);

      const otherSpelling = yield* reverseRefIndex.query({ targetDXN: URI.make(address.replace('%2F', '%2f')) });
      expect(otherSpelling).toEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('should handle nested references', () =>
    Effect.gen(function* () {
      const reverseRefIndex = new ReverseRefIndex(yield* SqlClient.SqlClient);
      yield* reverseRefIndex.migrate();

      const spaceId = SpaceId.random();
      const sourceObjectId = EntityId.random();
      const targetObjectId1 = EntityId.random();
      const targetObjectId2 = EntityId.random();
      const targetDxn1 = EID.make({ entityId: targetObjectId1 });
      const targetDxn2 = EID.make({ entityId: targetObjectId2 });

      const sourceObject: IndexerObject = {
        spaceId,
        queueId: EntityId.random(),
        queueNamespace: 'data',
        documentId: null,
        recordId: 1,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: sourceObjectId,
          [ATTR_TYPE]: TYPE_EXAMPLE,
          nested: {
            deep: {
              ref: { '/': targetDxn1 },
            },
          },
          simple: { '/': targetDxn2 },
        },
      };

      yield* reverseRefIndex.update([sourceObject]);

      const results1 = yield* reverseRefIndex.query({ targetDXN: targetDxn1 });
      expect(results1.length).toBe(1);
      expect(results1[0].propPath).toBe('nested.deep.ref');

      const results2 = yield* reverseRefIndex.query({ targetDXN: targetDxn2 });
      expect(results2.length).toBe(1);
      expect(results2[0].propPath).toBe('simple');
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('should handle array references', () =>
    Effect.gen(function* () {
      const reverseRefIndex = new ReverseRefIndex(yield* SqlClient.SqlClient);
      yield* reverseRefIndex.migrate();

      const spaceId = SpaceId.random();
      const sourceObjectId = EntityId.random();
      const targetObjectId1 = EntityId.random();
      const targetObjectId2 = EntityId.random();
      const targetDxn1 = EID.make({ entityId: targetObjectId1 });
      const targetDxn2 = EID.make({ entityId: targetObjectId2 });

      const sourceObject: IndexerObject = {
        spaceId,
        queueId: EntityId.random(),
        queueNamespace: 'data',
        documentId: null,
        recordId: 1,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: sourceObjectId,
          [ATTR_TYPE]: TYPE_EXAMPLE,
          items: [{ '/': targetDxn1 }, { '/': targetDxn2 }],
        },
      };

      yield* reverseRefIndex.update([sourceObject]);

      const results1 = yield* reverseRefIndex.query({ targetDXN: targetDxn1 });
      expect(results1.length).toBe(1);
      expect(results1[0].propPath).toBe('items.0');

      const results2 = yield* reverseRefIndex.query({ targetDXN: targetDxn2 });
      expect(results2.length).toBe(1);
      expect(results2[0].propPath).toBe('items.1');
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('should update references on object change', () =>
    Effect.gen(function* () {
      const reverseRefIndex = new ReverseRefIndex(yield* SqlClient.SqlClient);
      yield* reverseRefIndex.migrate();

      const spaceId = SpaceId.random();
      const queueId = EntityId.random();
      const sourceObjectId = EntityId.random();
      const targetObjectId1 = EntityId.random();
      const targetObjectId2 = EntityId.random();
      const targetDxn1 = EID.make({ entityId: targetObjectId1 });
      const targetDxn2 = EID.make({ entityId: targetObjectId2 });
      const recordId = 1;

      // Initial object with reference to target1.
      const sourceObject: IndexerObject = {
        spaceId,
        queueId,
        queueNamespace: 'data',
        documentId: null,
        recordId,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: sourceObjectId,
          [ATTR_TYPE]: TYPE_EXAMPLE,
          contact: { '/': targetDxn1 },
        },
      };

      yield* reverseRefIndex.update([sourceObject]);

      let results1 = yield* reverseRefIndex.query({ targetDXN: targetDxn1 });
      expect(results1.length).toBe(1);

      // Update object to reference target2 instead (same recordId).
      const updatedObject: IndexerObject = {
        spaceId,
        queueId,
        queueNamespace: 'data',
        documentId: null,
        recordId,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: sourceObjectId,
          [ATTR_TYPE]: TYPE_EXAMPLE,
          contact: { '/': targetDxn2 },
        },
      };

      yield* reverseRefIndex.update([updatedObject]);

      // Old reference should be gone.
      results1 = yield* reverseRefIndex.query({ targetDXN: targetDxn1 });
      expect(results1.length).toBe(0);

      // New reference should exist.
      const results2 = yield* reverseRefIndex.query({ targetDXN: targetDxn2 });
      expect(results2.length).toBe(1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('should handle objects without references', () =>
    Effect.gen(function* () {
      const reverseRefIndex = new ReverseRefIndex(yield* SqlClient.SqlClient);
      yield* reverseRefIndex.migrate();

      const spaceId = SpaceId.random();
      const sourceObjectId = EntityId.random();

      const sourceObject: IndexerObject = {
        spaceId,
        queueId: EntityId.random(),
        queueNamespace: 'data',
        documentId: null,
        recordId: 1,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: sourceObjectId,
          [ATTR_TYPE]: TYPE_EXAMPLE,
          name: 'Test Object',
          count: 42,
        },
      };

      yield* reverseRefIndex.update([sourceObject]);

      // Should not throw and no results for random DXN.
      const results = yield* reverseRefIndex.query({ targetDXN: EID.make({ entityId: EntityId.random() }) });
      expect(results.length).toBe(0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('should work with documentId instead of queueId', () =>
    Effect.gen(function* () {
      const reverseRefIndex = new ReverseRefIndex(yield* SqlClient.SqlClient);
      yield* reverseRefIndex.migrate();

      const spaceId = SpaceId.random();
      const sourceObjectId = EntityId.random();
      const targetObjectId = EntityId.random();
      const targetDXN = EID.make({ entityId: targetObjectId });

      const sourceObject: IndexerObject = {
        spaceId,
        queueId: null,
        queueNamespace: null,
        documentId: 'doc-123',
        recordId: 1,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: sourceObjectId,
          [ATTR_TYPE]: TYPE_EXAMPLE,
          ref: { '/': targetDXN },
        },
      };

      yield* reverseRefIndex.update([sourceObject]);

      const results = yield* reverseRefIndex.query({ targetDXN: targetDXN });
      expect(results.length).toBe(1);
      expect(results[0].propPath).toBe('ref');
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('indexes references to named entities, keyed without the version', () =>
    Effect.gen(function* () {
      const reverseRefIndex = new ReverseRefIndex(yield* SqlClient.SqlClient);
      yield* reverseRefIndex.migrate();

      const sourceObject: IndexerObject = {
        spaceId: SpaceId.random(),
        queueId: null,
        queueNamespace: null,
        documentId: 'doc-123',
        recordId: 1,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: EntityId.random(),
          [ATTR_TYPE]: TYPE_EXAMPLE,
          runnable: { '/': DXN.make('org.example.operation.foo') },
          versioned: { '/': DXN.make('org.example.operation.foo', '1.0.0') },
          other: { '/': DXN.make('org.example.operation.other') },
        },
      };

      yield* reverseRefIndex.update([sourceObject]);

      // Both spellings collapse to the unversioned key, so one lookup finds every version.
      const results = yield* reverseRefIndex.query({ targetDXN: DXN.make('org.example.operation.foo') });
      expect(results.map((row) => row.propPath).sort()).toEqual(['runnable', 'versioned']);

      const versioned = yield* reverseRefIndex.query({ targetDXN: DXN.make('org.example.operation.foo', '1.0.0') });
      expect(versioned.length).toBe(2);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe('ReverseRefIndex.queryReferrers', () => {
  const makeDocumentObject = (spaceId: SpaceId, documentId: string, data: Record<string, unknown>): IndexerObject => ({
    spaceId,
    queueId: null,
    queueNamespace: null,
    documentId,
    recordId: null,
    createdAt: null,
    updatedAt: Date.now(),
    data: { id: EntityId.random(), [ATTR_TYPE]: TYPE_PERSON, ...data },
  });

  /** Index through both indexes, the way the engine does: meta rows first, then reverse refs. */
  const indexObjects = (metaIndex: EntityMetaIndex, reverseRefIndex: ReverseRefIndex, objects: IndexerObject[]) =>
    Effect.gen(function* () {
      yield* metaIndex.update(objects);
      yield* metaIndex.lookupRecordIds(objects);
      yield* reverseRefIndex.update(objects);
    });

  it.effect('joins referrer rows to their document metadata, grouping paths per referrer', () =>
    Effect.gen(function* () {
      const metaIndex = new EntityMetaIndex(yield* SqlClient.SqlClient);
      const reverseRefIndex = new ReverseRefIndex(yield* SqlClient.SqlClient);
      yield* metaIndex.migrate();
      yield* reverseRefIndex.migrate();

      const spaceId = SpaceId.random();
      const targetId = EntityId.random();
      const target = { '/': EID.make({ entityId: targetId }) };
      const referrer = makeDocumentObject(spaceId, 'doc-referrer', {
        'owner': target,
        'nested': { link: target },
        // A field name containing the path separator must survive the escape round-trip.
        'dotted.name': target,
      });
      yield* indexObjects(metaIndex, reverseRefIndex, [referrer]);

      const referrers = yield* reverseRefIndex.queryReferrers({
        spaceId,
        targetDXN: EID.make({ entityId: targetId }),
      });
      expect(referrers).toHaveLength(1);
      expect(referrers[0].objectId).toBe(referrer.data.id);
      expect(referrers[0].documentId).toBe('doc-referrer');
      expect([...referrers[0].propPaths].sort()).toEqual([['dotted.name'], ['nested', 'link'], ['owner']]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('excludes referrers from other spaces and queue entities without a document', () =>
    Effect.gen(function* () {
      const metaIndex = new EntityMetaIndex(yield* SqlClient.SqlClient);
      const reverseRefIndex = new ReverseRefIndex(yield* SqlClient.SqlClient);
      yield* metaIndex.migrate();
      yield* reverseRefIndex.migrate();

      const spaceId = SpaceId.random();
      const targetId = EntityId.random();
      const target = { '/': EID.make({ entityId: targetId }) };
      const sameSpace = makeDocumentObject(spaceId, 'doc-same', { owner: target });
      const otherSpace = makeDocumentObject(SpaceId.random(), 'doc-other', { owner: target });
      const queueReferrer: IndexerObject = {
        ...makeDocumentObject(spaceId, '', { owner: target }),
        documentId: null,
        queueId: EntityId.random(),
        queueNamespace: 'data',
      };
      yield* indexObjects(metaIndex, reverseRefIndex, [sameSpace, otherSpace, queueReferrer]);

      const referrers = yield* reverseRefIndex.queryReferrers({
        spaceId,
        targetDXN: EID.make({ entityId: targetId }),
      });
      expect(referrers.map(({ objectId }) => objectId)).toEqual([sameSpace.data.id]);
    }).pipe(Effect.provide(TestLayer)),
  );

  // `propPathNormalized` is what an incoming-reference lookup by property matches on, so it must
  // name the property regardless of the array position the reference sat at.
  it.effect('stores the property path with and without array-index segments', () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const reverseRefIndex = new ReverseRefIndex(sql);
      yield* reverseRefIndex.migrate();

      const targetDXN = EID.make({ entityId: EntityId.random() });
      const sourceObject: IndexerObject = {
        spaceId: SpaceId.random(),
        queueId: EntityId.random(),
        queueNamespace: 'data',
        documentId: null,
        recordId: 1,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: EntityId.random(),
          [ATTR_TYPE]: TYPE_PERSON,
          items: [{ assignee: { '/': targetDXN } }],
        },
      };

      yield* reverseRefIndex.update([sourceObject]);

      const rows = yield* sql<{ propPath: string; propPathNormalized: string }>`
        SELECT propPath, propPathNormalized FROM reverseRef WHERE targetDXN = ${targetDXN}`;
      expect(rows).toEqual([{ propPath: 'items.0.assignee', propPathNormalized: 'items.assignee' }]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
