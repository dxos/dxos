//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as SqlClient from 'effect/sql/SqlClient';

import { KEY_FEED_BRANCH } from '@dxos/echo-protocol';
import {
  ATTR_DELETED,
  ATTR_META,
  ATTR_PARENT,
  ATTR_RELATION_SOURCE,
  ATTR_RELATION_TARGET,
  ATTR_TYPE,
} from '@dxos/echo/internal';
import { DXN, EFK, EID, EntityId, SpaceId } from '@dxos/keys';

import { ConvergenceKeyIntentStore } from '../convergence-key-intent-store.ts';
import { IndexTracker } from '../index-tracker.ts';
import { backfillNormalizedIds } from '../migrations/entity-meta/0009_backfill_normalized_ids.ts';
import { TestSqliteLayer as TestLayer } from '../testing/index.ts';
import { EntityMetaIndex } from './entity-meta-index.ts';
import type { IndexerObject } from './interface.ts';

const TYPE_PERSON = DXN.make('com.example.type.person', '0.1.0');
const TYPE_PERSON_VERSIONLESS = DXN.make('com.example.type.person');
const TYPE_RELATION = DXN.make('com.example.type.relation', '0.1.0');
const TYPE_RELATION_UPDATED = DXN.make('com.example.type.relationUpdated', '0.1.0');
const TYPE_WITH_UNDERSCORE = DXN.make('com.example.type.personextra', '0.1.0');
const TYPE_WITH_UNDERSCORE_VERSIONLESS = DXN.make('com.example.type.personextra');
const TYPE_UNDERSCORE_FALSE_POSITIVE = DXN.make('com.example.type.personaextra', '0.1.0');

describe('EntityMetaIndex', () => {
  // 0008 adds the normalized id columns without filling them, and the primary pass only rewrites a
  // row when its object next changes — so the backfill is what keeps the compiled query path, which
  // joins through these columns, from silently missing pre-upgrade objects.
  it.effect('backfills the normalized id columns for rows written before they existed', () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const index = new EntityMetaIndex(sql);
      yield* index.migrate();

      const spaceId = SpaceId.random();
      const otherSpaceId = SpaceId.random();
      const parentId = EntityId.random();
      const crossSpaceParentId = EntityId.random();
      const localRecordId = 9001;
      const crossSpaceRecordId = 9002;

      // A row as it stood before 0008: the EID columns are set, the normalized ones are not.
      for (const [recordId, parent, parentSpaceId] of [
        [localRecordId, parentId, spaceId],
        [crossSpaceRecordId, crossSpaceParentId, otherSpaceId],
      ] as const) {
        yield* sql`INSERT INTO objectMeta (recordId, spaceId, objectId, documentId, queueId, queueNamespace, entityKind, typeDXN, deleted, version, parent, parentId, sourceId, targetId)
          VALUES (${recordId}, ${spaceId}, ${EntityId.random()}, ${'doc'}, ${''}, ${''}, ${'object'}, ${TYPE_PERSON.toString()}, 0, 1,
            ${EID.make({ spaceId: parentSpaceId, entityId: parent })}, NULL, NULL, NULL)`;
      }

      yield* backfillNormalizedIds;

      const rows = yield* sql<{ recordId: number; parentId: string | null }>`
        SELECT recordId, parentId FROM objectMeta WHERE recordId IN (${localRecordId}, ${crossSpaceRecordId}) ORDER BY recordId`;
      // A local reference is normalized to its bare id; a cross-space one stays NULL, which is what
      // keeps the compiler's same-space joins from colliding on an id from another space.
      expect(rows).toEqual([
        { recordId: localRecordId, parentId },
        { recordId: crossSpaceRecordId, parentId: null },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('should match versioned types when queried by versionless type', () =>
    Effect.gen(function* () {
      const index = new EntityMetaIndex(yield* SqlClient.SqlClient);
      yield* index.migrate();

      const spaceId = SpaceId.random();
      const objectId = EntityId.random();

      const item: IndexerObject = {
        spaceId,
        queueId: EntityId.random(),
        queueNamespace: 'data',
        documentId: null,
        recordId: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: objectId,
          [ATTR_TYPE]: TYPE_PERSON,
          [ATTR_DELETED]: false,
        },
      };

      yield* index.update([item]);

      const results = yield* index.query({ spaceId, typeDXN: TYPE_PERSON_VERSIONLESS });
      expect(results.map((_) => _.objectId)).toEqual([objectId]);

      const otherTypeResults = yield* index.query({
        spaceId,
        typeDXN: DXN.make('com.example.type.other'),
      });
      expect(otherTypeResults).toEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('resolves a legacy single-slash type-identifier row when queried by the canonical form', () =>
    Effect.gen(function* () {
      const index = new EntityMetaIndex(yield* SqlClient.SqlClient);
      yield* index.migrate();
      const sql = yield* SqlClient.SqlClient;

      const spaceId = SpaceId.random();
      const objectId = EntityId.random();
      const schemaId = EntityId.random();

      const item: IndexerObject = {
        spaceId,
        queueId: EntityId.random(),
        queueNamespace: 'data',
        documentId: null,
        recordId: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: objectId,
          [ATTR_TYPE]: EID.make({ entityId: schemaId }),
          [ATTR_DELETED]: false,
        },
      };

      yield* index.update([item]);

      // The write path normalizes identifiers, so rewrite the row to the legacy single-slash form to
      // simulate a pre-normalization on-disk row (parameterized to avoid SQL injection).
      const legacyTypeDxn = `echo:/${schemaId}`;
      yield* sql`UPDATE objectMeta SET typeDXN = ${legacyTypeDxn} WHERE objectId = ${objectId}`;
      const [stored] = yield* sql<{ typeDXN: string }>`SELECT typeDXN FROM objectMeta WHERE objectId = ${objectId}`;
      expect(stored.typeDXN).toBe(legacyTypeDxn);

      // A canonical-form query must still resolve the legacy row without a reindex.
      const results = yield* index.query({ spaceId, typeDXN: EID.make({ entityId: schemaId }) });
      expect(results.map((meta) => meta.objectId)).toEqual([objectId]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('should not treat LIKE wildcards in versionless type queries', () =>
    Effect.gen(function* () {
      const index = new EntityMetaIndex(yield* SqlClient.SqlClient);
      yield* index.migrate();

      const spaceId = SpaceId.random();
      const objectIdMatch = EntityId.random();
      const objectIdFalsePositive = EntityId.random();

      const match: IndexerObject = {
        spaceId,
        queueId: EntityId.random(),
        queueNamespace: 'data',
        documentId: null,
        recordId: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: objectIdMatch,
          [ATTR_TYPE]: TYPE_WITH_UNDERSCORE,
          [ATTR_DELETED]: false,
        },
      };

      // Would match prior implementation because '_' is a LIKE wildcard.
      const falsePositive: IndexerObject = {
        spaceId,
        queueId: EntityId.random(),
        queueNamespace: 'data',
        documentId: null,
        recordId: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: objectIdFalsePositive,
          [ATTR_TYPE]: TYPE_UNDERSCORE_FALSE_POSITIVE,
          [ATTR_DELETED]: false,
        },
      };

      yield* index.update([match, falsePositive]);

      const queryResults = yield* index.query({ spaceId, typeDXN: TYPE_WITH_UNDERSCORE_VERSIONLESS });
      expect(queryResults.map((_) => _.objectId)).toEqual([objectIdMatch]);

      const queryTypesResults = yield* index.queryTypes({
        spaceIds: [spaceId],
        typeDxns: [TYPE_WITH_UNDERSCORE_VERSIONLESS],
        includeAllQueues: true,
      });
      expect(queryTypesResults.map((_) => _.objectId)).toEqual([objectIdMatch]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('queryChildren matches a parent named with or without its space, and feed items by queue', () =>
    Effect.gen(function* () {
      const index = new EntityMetaIndex(yield* SqlClient.SqlClient);
      yield* index.migrate();

      const spaceId = SpaceId.random();
      const parentId = EntityId.random();
      const [bareChild, qualifiedChild, crossSpaceChild, feedItem] = Array.from({ length: 4 }, () => EntityId.random());
      const document = (id: EntityId, parent: EID.EID): IndexerObject => ({
        spaceId,
        queueId: null,
        queueNamespace: null,
        documentId: `doc-${id}`,
        recordId: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: { id, [ATTR_TYPE]: TYPE_PERSON, [ATTR_DELETED]: false, [ATTR_PARENT]: parent },
      });
      const objects: IndexerObject[] = [
        document(bareChild, EID.make({ entityId: parentId })),
        document(qualifiedChild, EID.make({ spaceId, entityId: parentId })),
        document(crossSpaceChild, EID.make({ spaceId: SpaceId.random(), entityId: parentId })),
        {
          spaceId,
          queueId: parentId,
          queueNamespace: 'data',
          documentId: null,
          recordId: null,
          createdAt: null,
          updatedAt: Date.now(),
          data: { id: feedItem, [ATTR_TYPE]: TYPE_PERSON, [ATTR_DELETED]: false },
        },
      ];
      yield* index.update(objects);

      const children = yield* index.queryChildren({ spaceId: [spaceId], parentIds: [parentId] });
      expect(children.map((child) => child.objectId).sort()).toEqual([bareChild, qualifiedChild, feedItem].sort());
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('should store and update object metadata', () =>
    Effect.gen(function* () {
      const index = new EntityMetaIndex(yield* SqlClient.SqlClient);
      yield* index.migrate();

      const spaceId = SpaceId.random();
      const objectId1 = EntityId.random();
      const objectId2 = EntityId.random();

      const item1: IndexerObject = {
        spaceId,
        queueId: EntityId.random(),
        queueNamespace: 'data',
        documentId: null,
        recordId: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: objectId1,
          [ATTR_TYPE]: TYPE_PERSON,
          [ATTR_DELETED]: false,
        },
      };

      const item2: IndexerObject = {
        spaceId,
        queueId: null,
        queueNamespace: null,
        documentId: 'doc-123',
        recordId: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: objectId2,
          [ATTR_TYPE]: TYPE_RELATION,
          [ATTR_RELATION_SOURCE]: EID.make({ spaceId: spaceId, entityId: EntityId.random() }),
          [ATTR_RELATION_TARGET]: EID.make({ spaceId: spaceId, entityId: EntityId.random() }),
          [ATTR_DELETED]: false,
        },
      };

      // 1. Initial Insert
      yield* index.update([item1, item2]);

      // Verify Query.
      const results = yield* index.query({ spaceId, typeDXN: TYPE_PERSON });
      expect(results.length).toBe(1);
      expect(results[0].objectId).toBe(objectId1);
      expect(results[0].version).toBe(1);

      const relationResults = yield* index.query({ spaceId, typeDXN: TYPE_RELATION });
      expect(relationResults.length).toBe(1);
      expect(relationResults[0].objectId).toBe(objectId2);
      expect(relationResults[0].entityKind).toBe('relation');
      expect(relationResults[0].source).toBe(item2.data[ATTR_RELATION_SOURCE]);
      expect(relationResults[0].target).toBe(item2.data[ATTR_RELATION_TARGET]);
      expect(relationResults[0].version).toBe(2);

      // 2. Update existing object (item1 matches by queueId)
      const item1Update: IndexerObject = {
        ...item1,
        data: {
          ...item1.data,
          [ATTR_DELETED]: true,
        },
      };

      yield* index.update([item1Update]);

      const updatedResults = yield* index.query({ spaceId, typeDXN: TYPE_PERSON });
      // Depending on implementation, query might filter deleted or not.
      // Current implementation is SELECT * without deleted filter for queryType
      expect(updatedResults.length).toBe(1);
      expect(updatedResults[0].deleted).toBe(true);
      expect(updatedResults[0].version).toBe(3); // Incremented globally

      // 3. Update existing object by documentId (item2)
      const item2Update: IndexerObject = {
        ...item2,
        data: {
          ...item2.data,
          [ATTR_TYPE]: TYPE_RELATION_UPDATED,
        },
      };

      yield* index.update([item2Update]);

      const newTypeResults = yield* index.query({ spaceId, typeDXN: TYPE_RELATION_UPDATED });
      expect(newTypeResults.length).toBe(1);
      expect(newTypeResults[0].version).toBe(4);
      expect(newTypeResults[0].objectId).toBe(objectId2);

      const oldTypeResults = yield* index.query({ spaceId, typeDXN: TYPE_RELATION });
      expect(oldTypeResults.length).toBe(0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('should support queryAll/queryTypes/queryRelations', () =>
    Effect.gen(function* () {
      const index = new EntityMetaIndex(yield* SqlClient.SqlClient);
      yield* index.migrate();

      const spaceId = SpaceId.random();
      const objectId1 = EntityId.random();
      const objectId2 = EntityId.random();
      const relationId = EntityId.random();

      const item1: IndexerObject = {
        spaceId,
        queueId: EntityId.random(),
        queueNamespace: 'data',
        documentId: null,
        recordId: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: objectId1,
          [ATTR_TYPE]: TYPE_PERSON,
          [ATTR_DELETED]: false,
        },
      };

      const item2: IndexerObject = {
        spaceId,
        queueId: EntityId.random(),
        queueNamespace: 'data',
        documentId: null,
        recordId: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: objectId2,
          [ATTR_TYPE]: TYPE_RELATION,
          [ATTR_DELETED]: false,
        },
      };

      const relation: IndexerObject = {
        spaceId,
        queueId: EntityId.random(),
        queueNamespace: 'data',
        documentId: null,
        recordId: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: relationId,
          [ATTR_TYPE]: TYPE_RELATION,
          [ATTR_RELATION_SOURCE]: EID.make({ entityId: objectId1 }),
          [ATTR_RELATION_TARGET]: EID.make({ entityId: objectId2 }),
          [ATTR_DELETED]: false,
        },
      };

      yield* index.update([item1, item2, relation]);

      const all = yield* index.queryAll({ spaceIds: [spaceId], includeAllQueues: true });
      expect(all.map((_) => _.objectId).sort()).toEqual([objectId1, objectId2, relationId].sort());

      const allNoQueues = yield* index.queryAll({ spaceIds: [spaceId] });
      expect(allNoQueues).toEqual([]);

      const types = yield* index.queryTypes({
        spaceIds: [spaceId],
        typeDxns: [TYPE_PERSON, TYPE_RELATION],
        includeAllQueues: true,
      });
      expect(types.map((_) => _.objectId).sort()).toEqual([objectId1, objectId2, relationId].sort());

      const onlyPerson = yield* index.queryTypes({
        spaceIds: [spaceId],
        typeDxns: [TYPE_PERSON],
        includeAllQueues: true,
      });
      expect(onlyPerson.map((_) => _.objectId)).toEqual([objectId1]);

      const onlyPersonVersionless = yield* index.queryTypes({
        spaceIds: [spaceId],
        typeDxns: [TYPE_PERSON_VERSIONLESS],
        includeAllQueues: true,
      });
      expect(onlyPersonVersionless.map((_) => _.objectId)).toEqual([objectId1]);

      const notPerson = yield* index.queryTypes({
        spaceIds: [spaceId],
        typeDxns: [TYPE_PERSON],
        inverted: true,
        includeAllQueues: true,
      });
      expect(notPerson.map((_) => _.objectId).sort()).toEqual([objectId2, relationId].sort());

      const notPersonVersionless = yield* index.queryTypes({
        spaceIds: [spaceId],
        typeDxns: [TYPE_PERSON_VERSIONLESS],
        inverted: true,
        includeAllQueues: true,
      });
      expect(notPersonVersionless.map((_) => _.objectId).sort()).toEqual([objectId2, relationId].sort());

      const emptyTypes = yield* index.queryTypes({ spaceIds: [spaceId], typeDxns: [] });
      expect(emptyTypes).toEqual([]);

      const notEmptyTypes = yield* index.queryTypes({
        spaceIds: [spaceId],
        typeDxns: [],
        inverted: true,
        includeAllQueues: true,
      });
      expect(notEmptyTypes.map((_) => _.objectId).sort()).toEqual([objectId1, objectId2, relationId].sort());

      const bySource = yield* index.queryRelations({
        endpoint: 'source',
        anchorDxns: [EID.make({ entityId: objectId1 })],
      });
      expect(bySource.map((_) => _.objectId)).toEqual([relationId]);

      const byTarget = yield* index.queryRelations({
        endpoint: 'target',
        anchorDxns: [EID.make({ entityId: objectId2 })],
      });
      expect(byTarget.map((_) => _.objectId)).toEqual([relationId]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('keeps a relation endpoint whose address is echo-fk, with no local id', () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const index = new EntityMetaIndex(sql);
      yield* index.migrate();

      const spaceId = SpaceId.random();
      const relationId = EntityId.random();
      const address = EFK.make({ spaceId, mount: 'crm', id: 'organizations/12' });
      // Untyped because `ObjectJSON` declares an endpoint as an EID.
      const endpoints: Record<string, unknown> = {
        [ATTR_RELATION_SOURCE]: EID.make({ entityId: EntityId.random() }),
        [ATTR_RELATION_TARGET]: address,
      };
      yield* index.update([
        {
          spaceId,
          queueId: null,
          queueNamespace: null,
          documentId: 'doc',
          recordId: null,
          createdAt: null,
          updatedAt: Date.now(),
          data: {
            id: relationId,
            [ATTR_TYPE]: TYPE_RELATION,
            ...endpoints,
            [ATTR_DELETED]: false,
          },
        },
      ]);

      const rows = yield* sql<{ targetId: string | null; target: string | null }>`
        SELECT targetId, target FROM objectMeta WHERE objectId = ${relationId}`;
      expect(rows).toEqual([{ targetId: null, target: address }]);

      const byTarget = yield* index.queryRelations({ endpoint: 'target', anchorDxns: [address] });
      expect(byTarget.map((_) => _.objectId)).toEqual([relationId]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('should set createdAt and updatedAt from source timestamp on insert and updatedAt on update', () =>
    Effect.gen(function* () {
      const index = new EntityMetaIndex(yield* SqlClient.SqlClient);
      yield* index.migrate();

      const spaceId = SpaceId.random();
      const objectId = EntityId.random();
      const queueId = EntityId.random();

      const insertTimestamp = 1700000000000;
      const item: IndexerObject = {
        spaceId,
        queueId,
        queueNamespace: 'data',
        documentId: null,
        recordId: null,
        createdAt: null,
        updatedAt: insertTimestamp,
        data: {
          id: objectId,
          [ATTR_TYPE]: TYPE_PERSON,
          [ATTR_DELETED]: false,
        },
      };

      yield* index.update([item]);

      const results = yield* index.query({ spaceId, typeDXN: TYPE_PERSON });
      expect(results.length).toBe(1);
      expect(results[0].createdAt).toBe(insertTimestamp);
      expect(results[0].updatedAt).toBe(insertTimestamp);

      const updateTimestamp = 1700001000000;
      yield* index.update([{ ...item, updatedAt: updateTimestamp, data: { ...item.data, [ATTR_DELETED]: true } }]);

      const updated = yield* index.query({ spaceId, typeDXN: TYPE_PERSON });
      expect(updated[0].createdAt).toBe(insertTimestamp);
      expect(updated[0].updatedAt).toBe(updateTimestamp);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('should query by time range', () =>
    Effect.gen(function* () {
      const index = new EntityMetaIndex(yield* SqlClient.SqlClient);
      yield* index.migrate();

      const spaceId = SpaceId.random();
      const queueId1 = EntityId.random();
      const queueId2 = EntityId.random();
      const objectId1 = EntityId.random();
      const objectId2 = EntityId.random();

      const earlyTimestamp = 1700000000000;
      const midpoint = 1700000500000;
      const lateTimestamp = 1700001000000;

      yield* index.update([
        {
          spaceId,
          queueId: queueId1,
          queueNamespace: 'data',
          documentId: null,
          recordId: null,
          createdAt: null,
          updatedAt: earlyTimestamp,
          data: { id: objectId1, [ATTR_TYPE]: TYPE_PERSON, [ATTR_DELETED]: false },
        },
      ]);

      yield* index.update([
        {
          spaceId,
          queueId: queueId2,
          queueNamespace: 'data',
          documentId: null,
          recordId: null,
          createdAt: null,
          updatedAt: lateTimestamp,
          data: { id: objectId2, [ATTR_TYPE]: TYPE_PERSON, [ATTR_DELETED]: false },
        },
      ]);

      // Query all -- both should match.
      const all = yield* index.queryByTimeRange({ spaceIds: [spaceId], includeAllQueues: true });
      expect(all.map((_) => _.objectId).sort()).toEqual([objectId1, objectId2].sort());

      // Query only objects updated after midpoint (object2 has lateTimestamp).
      const afterMid = yield* index.queryByTimeRange({
        spaceIds: [spaceId],
        updatedAfter: midpoint,
        includeAllQueues: true,
      });
      expect(afterMid.map((_) => _.objectId)).toEqual([objectId2]);

      // Query only objects created before midpoint (object1 has earlyTimestamp).
      const beforeMid = yield* index.queryByTimeRange({
        spaceIds: [spaceId],
        createdBefore: midpoint,
        includeAllQueues: true,
      });
      expect(beforeMid.map((_) => _.objectId)).toEqual([objectId1]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('should round-trip queueNamespace and persist it through updates', () =>
    Effect.gen(function* () {
      const index = new EntityMetaIndex(yield* SqlClient.SqlClient);
      yield* index.migrate();

      const spaceId = SpaceId.random();
      const traceQueueId = EntityId.random();
      const traceObjectId = EntityId.random();

      // Initial insert with 'trace' namespace.
      const traceItem: IndexerObject = {
        spaceId,
        queueId: traceQueueId,
        queueNamespace: 'trace',
        documentId: null,
        recordId: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: traceObjectId,
          [ATTR_TYPE]: TYPE_PERSON,
          [ATTR_DELETED]: false,
        },
      };
      yield* index.update([traceItem]);

      const initial = yield* index.queryAll({ spaceIds: [spaceId], includeAllQueues: true });
      expect(initial).toHaveLength(1);
      expect(initial[0].queueNamespace).toBe('trace');

      // Re-index the same object: the UPDATE branch must preserve the namespace.
      yield* index.update([{ ...traceItem, updatedAt: Date.now() + 1 }]);

      const afterUpdate = yield* index.queryAll({ spaceIds: [spaceId], includeAllQueues: true });
      expect(afterUpdate).toHaveLength(1);
      expect(afterUpdate[0].queueNamespace).toBe('trace');
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('indexes a string convergence key and treats any other shape as no key', () =>
    Effect.gen(function* () {
      const index = new EntityMetaIndex(yield* SqlClient.SqlClient);
      yield* index.migrate();

      const spaceId = SpaceId.random();
      const keyed = EntityId.random();
      const malformed = EntityId.random();
      const makeItem = (id: EntityId, meta: unknown): IndexerObject => ({
        spaceId,
        queueId: null,
        queueNamespace: null,
        documentId: `doc-${id}`,
        recordId: null,
        createdAt: null,
        updatedAt: Date.now(),
        // Parsed from JSON because the malformed meta shape under test has no static type.
        data: JSON.parse(JSON.stringify({ id, [ATTR_TYPE]: TYPE_PERSON, [ATTR_DELETED]: false, '@meta': meta })),
      });

      yield* index.update([
        makeItem(keyed, { keys: [], convergenceKey: 'example.com/thing/a' }),
        makeItem(malformed, { keys: [], convergenceKey: 42 }),
      ]);

      const rows = yield* index.queryByConvergenceKeys(spaceId, ['example.com/thing/a', '42']);
      expect(rows.map((row) => row.objectId)).toEqual([keyed]);
      const all = yield* index.queryAll({ spaceIds: [spaceId] });
      expect(all.find((row) => row.objectId === malformed)?.convergenceKey).toBeNull();
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('indexes meta annotations as JSON and stores null when there are none', () =>
    Effect.gen(function* () {
      const index = new EntityMetaIndex(yield* SqlClient.SqlClient);
      yield* index.migrate();

      const spaceId = SpaceId.random();
      const annotated = EntityId.random();
      const plain = EntityId.random();
      const makeItem = (id: EntityId, meta: unknown): IndexerObject => ({
        spaceId,
        queueId: null,
        queueNamespace: null,
        documentId: `doc-${id}`,
        recordId: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: JSON.parse(JSON.stringify({ id, [ATTR_TYPE]: TYPE_PERSON, [ATTR_DELETED]: false, '@meta': meta })),
      });

      yield* index.update([
        makeItem(annotated, { keys: [], annotations: { 'org.example.annotation.status': 'done' } }),
        makeItem(plain, { keys: [], annotations: {} }),
      ]);

      const rows = yield* index.queryAll({ spaceIds: [spaceId] });
      const annotations = (id: EntityId) => rows.find((row) => row.objectId === id)?.annotations;
      expect(JSON.parse(annotations(annotated) ?? 'null')).toEqual({ 'org.example.annotation.status': 'done' });
      expect(annotations(plain)).toBeNull();
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('cursors under retired index names are purged so pre-convergenceKey data re-indexes', () =>
    Effect.gen(function* () {
      // A build before `convergenceKey` tracked its progress under the retired names (`fts5`,
      // `reverseRef`); rows it indexed hold NULL keys and re-indexing is per-object, so those
      // cursors must not survive the upgrade — the bumped names re-present every document.
      // Simulate the old vintage: its own init created the table before the retirement
      // migration existed, so the rows are in place when the migrations first run here.
      const sql = yield* SqlClient.SqlClient;
      yield* sql`CREATE TABLE indexCursor (
        indexName TEXT NOT NULL,
        spaceId TEXT NOT NULL DEFAULT '',
        sourceName TEXT NOT NULL,
        resourceId TEXT NOT NULL DEFAULT '',
        cursor,
        PRIMARY KEY (indexName, spaceId, sourceName, resourceId)
      )`;
      const tracker = new IndexTracker(yield* SqlClient.SqlClient);
      yield* tracker.updateCursors([
        { indexName: 'fts5', spaceId: null, sourceName: 'automerge', resourceId: 'doc-1', cursor: 'heads-1' },
        { indexName: 'reverseRef', spaceId: null, sourceName: 'automerge', resourceId: 'doc-1', cursor: 'heads-1' },
        { indexName: 'fts6', spaceId: null, sourceName: 'automerge', resourceId: 'doc-1', cursor: 'heads-1' },
      ]);

      yield* tracker.migrate();

      expect(yield* tracker.queryCursors({ indexName: 'fts5' })).toEqual([]);
      expect(yield* tracker.queryCursors({ indexName: 'reverseRef' })).toEqual([]);
      // `fts6` is retired too: that leg became the object snapshot store, and re-presenting every
      // document under the new name is what fills the new table.
      expect(yield* tracker.queryCursors({ indexName: 'fts6' })).toEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('a fresh database keeps its index cursors across migration', () =>
    Effect.gen(function* () {
      const tracker = new IndexTracker(yield* SqlClient.SqlClient);
      yield* tracker.migrate();

      const index = new EntityMetaIndex(yield* SqlClient.SqlClient);
      yield* index.migrate();
      yield* tracker.updateCursors([
        { indexName: 'fts6', spaceId: null, sourceName: 'automerge', resourceId: 'doc-1', cursor: 'heads-1' },
      ]);

      // Re-running the migrations (every startup does) must not wipe progress under live names.
      yield* index.migrate();
      yield* tracker.migrate();
      expect(yield* tracker.queryCursors({ indexName: 'fts6' })).toHaveLength(1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('convergence-key intents survive until cleared, bounded by the id captured at read time', () =>
    Effect.gen(function* () {
      const store = new ConvergenceKeyIntentStore(yield* SqlClient.SqlClient);
      yield* store.migrate();

      const spaceId = SpaceId.random();
      yield* store.record([
        { spaceId, convergenceKey: 'example.com/thing/a' },
        { spaceId, convergenceKey: 'example.com/thing/b' },
        { spaceId, convergenceKey: 'example.com/thing/a' }, // Re-recorded — deduplicated on read.
      ]);

      const { maxId, intents } = yield* store.take();
      expect([...(intents.get(spaceId) ?? [])].sort()).toEqual(['example.com/thing/a', 'example.com/thing/b']);

      // A key recorded after the read (a concurrent indexing pass) must survive the clear.
      yield* store.record([{ spaceId, convergenceKey: 'example.com/thing/a' }]);
      yield* store.clear(spaceId, 'example.com/thing/a', maxId);
      yield* store.clear(spaceId, 'example.com/thing/b', maxId);

      const remaining = yield* store.take();
      expect([...(remaining.intents.get(spaceId) ?? [])]).toEqual(['example.com/thing/a']);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('windows a queue read by cursor position and limit', () =>
    Effect.gen(function* () {
      const index = new EntityMetaIndex(yield* SqlClient.SqlClient);
      yield* index.migrate();

      const spaceId = SpaceId.random();
      const queueId = EntityId.random();
      const positioned = [0, 1, 2, 3].map((position) => ({
        position,
        item: {
          spaceId,
          queueId,
          queueNamespace: 'data',
          documentId: null,
          recordId: null,
          queuePosition: position,
          createdAt: null,
          updatedAt: Date.now(),
          data: { id: EntityId.random(), [ATTR_TYPE]: TYPE_PERSON, [ATTR_DELETED]: false },
        } satisfies IndexerObject,
      }));
      // A local block that has not been positioned yet — it has no place in the cursor ordering.
      const unpositioned: IndexerObject = {
        spaceId,
        queueId,
        queueNamespace: 'data',
        documentId: null,
        recordId: null,
        queuePosition: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: { id: EntityId.random(), [ATTR_TYPE]: TYPE_PERSON, [ATTR_DELETED]: false },
      };
      yield* index.update([...positioned.map(({ item }) => item), unpositioned]);

      const all = yield* index.queryAll({ spaceIds: [], queues: [{ queueId, spaceId }] });
      expect(all).toHaveLength(5);

      const afterCursor = yield* index.queryAll({
        spaceIds: [],
        queues: [{ queueId, spaceId }],
        window: { kind: 'cursor', after: 1 },
      });
      expect(afterCursor.map((row) => row.queuePosition)).toEqual([2, 3]);

      const page = yield* index.queryAll({
        spaceIds: [],
        queues: [{ queueId, spaceId }],
        window: { kind: 'cursor', after: 0, limit: 2 },
      });
      expect(page.map((row) => row.queuePosition)).toEqual([1, 2]);

      const typed = yield* index.queryTypes({
        spaceIds: [],
        queues: [{ queueId, spaceId }],
        typeDxns: [TYPE_PERSON],
        window: { kind: 'cursor', after: 2 },
      });
      expect(typed.map((row) => row.queuePosition)).toEqual([3]);

      // A cursor read never sees the unpositioned block, which has no place in the ordering yet.
      const fromStart = yield* index.queryAll({
        spaceIds: [],
        queues: [{ queueId, spaceId }],
        window: { kind: 'cursor', after: -1 },
      });
      expect(fromStart.map((row) => row.queuePosition)).toEqual([0, 1, 2, 3]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('the natural cap orders by code unit, which is what the executor sorts by', () =>
    Effect.gen(function* () {
      const index = new EntityMetaIndex(yield* SqlClient.SqlClient);
      yield* index.migrate();

      const spaceId = SpaceId.random();
      const queueId = EntityId.random();
      // The id format check is case-insensitive, and BINARY puts every upper-case id before every
      // lower-case one — the boundary a locale collation would order the other way.
      const upper = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
      const lower = '01arz3ndektsv4rrffq69g5fab';
      const makeItem = (objectId: string): IndexerObject => ({
        spaceId,
        queueId,
        queueNamespace: 'data',
        documentId: null,
        recordId: null,
        queuePosition: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: { id: objectId, [ATTR_TYPE]: TYPE_PERSON, [ATTR_DELETED]: false },
      });
      yield* index.update([makeItem(upper), makeItem(lower)]);

      const oldest = yield* index.queryAll({
        spaceIds: [],
        queues: [{ queueId, spaceId }],
        window: { kind: 'natural', direction: 'asc', limit: 1 },
      });
      expect(oldest.map((row) => row.objectId)).toEqual([upper]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('a queue read is scoped to its space, so a colliding queue id cannot leak', () =>
    Effect.gen(function* () {
      const index = new EntityMetaIndex(yield* SqlClient.SqlClient);
      yield* index.migrate();

      // The same queue id in two spaces — the case a bare `queueId` match cannot tell apart.
      const queueId = EntityId.random();
      const [mine, theirs] = [SpaceId.random(), SpaceId.random()];
      const makeItem = (spaceId: SpaceId, objectId: string): IndexerObject => ({
        spaceId,
        queueId,
        queueNamespace: 'data',
        documentId: null,
        recordId: null,
        queuePosition: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: { id: objectId, [ATTR_TYPE]: TYPE_PERSON, [ATTR_DELETED]: false },
      });
      const mineId = EntityId.random();
      const theirsId = EntityId.random();
      yield* index.update([makeItem(mine, mineId), makeItem(theirs, theirsId)]);

      const scoped = yield* index.queryAll({ spaceIds: [], queues: [{ queueId, spaceId: mine }] });
      expect(scoped.map((row) => row.objectId)).toEqual([mineId]);

      const typed = yield* index.queryTypes({
        spaceIds: [],
        queues: [{ queueId, spaceId: mine }],
        typeDxns: [TYPE_PERSON],
      });
      expect(typed.map((row) => row.objectId)).toEqual([mineId]);

      // An unqualified feed URI names no space to scope to, so it still matches on the id alone.
      const unscoped = yield* index.queryAll({ spaceIds: [], queues: [{ queueId }] });
      expect(unscoped.map((row) => row.objectId).sort()).toEqual([mineId, theirsId].sort());
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('caps a queue read in natural order without a cursor', () =>
    Effect.gen(function* () {
      const index = new EntityMetaIndex(yield* SqlClient.SqlClient);
      yield* index.migrate();

      const spaceId = SpaceId.random();
      const queueId = EntityId.random();
      const objectIds = Array.from({ length: 5 }, () => EntityId.random()).sort();
      const makeItem = (objectId: string, deleted: boolean): IndexerObject => ({
        spaceId,
        queueId,
        queueNamespace: 'data',
        documentId: null,
        recordId: null,
        // Unpositioned, as a locally appended block is: a natural read still has to see it.
        queuePosition: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: { id: objectId, [ATTR_TYPE]: TYPE_PERSON, [ATTR_DELETED]: deleted },
      });
      yield* index.update(objectIds.map((objectId) => makeItem(objectId, false)));

      const oldest = yield* index.queryAll({
        spaceIds: [],
        queues: [{ queueId, spaceId }],
        window: { kind: 'natural', direction: 'asc', limit: 2 },
      });
      expect(oldest.map((row) => row.objectId)).toEqual(objectIds.slice(0, 2));

      const newest = yield* index.queryAll({
        spaceIds: [],
        queues: [{ queueId, spaceId }],
        window: { kind: 'natural', direction: 'desc', limit: 2 },
      });
      expect(newest.map((row) => row.objectId)).toEqual(objectIds.slice(-2).reverse());

      const typed = yield* index.queryTypes({
        spaceIds: [],
        queues: [{ queueId, spaceId }],
        typeDxns: [TYPE_PERSON],
        window: { kind: 'natural', direction: 'asc', limit: 3 },
      });
      expect(typed.map((row) => row.objectId)).toEqual(objectIds.slice(0, 3));

      // The cap counts only rows the caller keeps, so the deleted head does not eat into it.
      yield* index.update(objectIds.slice(0, 2).map((objectId) => makeItem(objectId, true)));
      const live = yield* index.queryAll({
        spaceIds: [],
        queues: [{ queueId, spaceId }],
        window: { kind: 'natural', direction: 'asc', limit: 2, deleted: false },
      });
      expect(live.map((row) => row.objectId)).toEqual(objectIds.slice(2, 4));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('skips into a natural window before capping it', () =>
    Effect.gen(function* () {
      const index = new EntityMetaIndex(yield* SqlClient.SqlClient);
      yield* index.migrate();

      const spaceId = SpaceId.random();
      const queueId = EntityId.random();
      const objectIds = Array.from({ length: 6 }, () => EntityId.random()).sort();
      yield* index.update(
        objectIds.map((objectId, position): IndexerObject => ({
          spaceId,
          queueId,
          queueNamespace: 'data',
          documentId: null,
          recordId: null,
          queuePosition: null,
          createdAt: null,
          updatedAt: Date.now(),
          data: { id: objectId, [ATTR_TYPE]: TYPE_PERSON, [ATTR_DELETED]: position === 5 },
        })),
      );

      // The skip counts only rows the caller keeps, so the deleted newest row does not eat into it.
      const page = yield* index.queryAll({
        spaceIds: [],
        queues: [{ queueId, spaceId }],
        window: { kind: 'natural', direction: 'desc', limit: 2, skip: 1, deleted: false },
      });
      expect(page.map((row) => row.objectId)).toEqual([objectIds[3], objectIds[2]]);

      const typed = yield* index.queryTypes({
        spaceIds: [],
        queues: [{ queueId, spaceId }],
        typeDxns: [TYPE_PERSON],
        window: { kind: 'natural', direction: 'asc', limit: 2, skip: 2 },
      });
      expect(typed.map((row) => row.objectId)).toEqual([objectIds[2], objectIds[3]]);
    }).pipe(Effect.provide(TestLayer)),
  );

  describe('feed branches', () => {
    /** Indexes a six-item feed: three main rows, then two on `branch` and one on `otherBranch`. */
    const setupBranchedFeed = Effect.fnUntraced(function* () {
      const index = new EntityMetaIndex(yield* SqlClient.SqlClient);
      yield* index.migrate();

      const spaceId = SpaceId.random();
      const queueId = EntityId.random();
      const branch = EntityId.random();
      const otherBranch = EntityId.random();
      const objectIds = Array.from({ length: 6 }, () => EntityId.random()).sort();
      // Main rows sort first, so a limit applied before the branch filter would return none of the branch.
      const branchOf = [undefined, undefined, undefined, branch, branch, otherBranch];
      const makeItem = (objectId: string, itemBranch: string | undefined): IndexerObject => ({
        spaceId,
        queueId,
        queueNamespace: 'data',
        documentId: null,
        recordId: null,
        queuePosition: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: objectId,
          [ATTR_TYPE]: TYPE_PERSON,
          [ATTR_DELETED]: false,
          ...(itemBranch !== undefined ? { [ATTR_META]: { keys: [{ source: KEY_FEED_BRANCH, id: itemBranch }] } } : {}),
        },
      });
      yield* index.update(objectIds.map((objectId, position) => makeItem(objectId, branchOf[position])));

      return { index, spaceId, queueId, branch, otherBranch, objectIds, branchOf, makeItem };
    });

    it.effect("indexes each feed item's branch", () =>
      Effect.gen(function* () {
        const { index, spaceId, queueId, objectIds, branchOf } = yield* setupBranchedFeed();
        const all = yield* index.queryAll({ spaceIds: [], queues: [{ queueId, spaceId }] });
        expect(new Map(all.map((row) => [row.objectId, row.queueBranch]))).toEqual(
          new Map(objectIds.map((objectId, position) => [objectId, branchOf[position] ?? null])),
        );
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect('filters a queue read by branch before its limit', () =>
      Effect.gen(function* () {
        const { index, spaceId, queueId, branch, objectIds } = yield* setupBranchedFeed();
        const firstOfBranch = yield* index.queryAll({
          spaceIds: [],
          queues: [{ queueId, spaceId, branches: [branch] }],
          window: { kind: 'natural', direction: 'asc', limit: 1 },
        });
        expect(firstOfBranch.map((row) => row.objectId)).toEqual([objectIds[3]]);
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect('queries types on the main branch only', () =>
      Effect.gen(function* () {
        const { index, spaceId, queueId, objectIds } = yield* setupBranchedFeed();
        const main = yield* index.queryTypes({
          spaceIds: [],
          queues: [{ queueId, spaceId, branches: [null] }],
          typeDxns: [TYPE_PERSON],
        });
        expect(main.map((row) => row.objectId).sort()).toEqual(objectIds.slice(0, 3));
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect('windows a read across two branches', () =>
      Effect.gen(function* () {
        const { index, spaceId, queueId, otherBranch, objectIds } = yield* setupBranchedFeed();
        const newestOfBoth = yield* index.queryAll({
          spaceIds: [],
          queues: [{ queueId, spaceId, branches: [null, otherBranch] }],
          window: { kind: 'natural', direction: 'desc', limit: 2 },
        });
        expect(newestOfBoth.map((row) => row.objectId)).toEqual([objectIds[5], objectIds[2]]);
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect('returns nothing for an empty branch list', () =>
      Effect.gen(function* () {
        const { index, spaceId, queueId } = yield* setupBranchedFeed();
        const none = yield* index.queryAll({ spaceIds: [], queues: [{ queueId, spaceId, branches: [] }] });
        expect(none).toEqual([]);
      }).pipe(Effect.provide(TestLayer)),
    );

    // A removal tombstone carries no `@meta`, so the row keeps the branch its body was indexed with.
    it.effect('keeps the branch of a removed item', () =>
      Effect.gen(function* () {
        const { index, spaceId, queueId, branch, objectIds, makeItem } = yield* setupBranchedFeed();
        yield* index.update([
          {
            ...makeItem(objectIds[3], undefined),
            data: { id: objectIds[3], [ATTR_DELETED]: true },
          },
        ]);
        const removed = yield* index.lookupByObjectId({ spaceId, queueId, objectId: objectIds[3] });
        expect(removed?.deleted).toBe(true);
        expect(removed?.queueBranch).toEqual(branch);
      }).pipe(Effect.provide(TestLayer)),
    );

    // Narrowing the feed to its main branch removes exactly the rows of the others.
    it.effect('selects the record ids of rows off the main branch', () =>
      Effect.gen(function* () {
        const { index, spaceId, queueId, objectIds } = yield* setupBranchedFeed();
        const branchRecordIds = yield* index.selectFeedBranchRecordIds({ spaceId, queueId });
        expect(branchRecordIds).toHaveLength(3);
        yield* index.deleteByRecordIds(branchRecordIds);
        const remaining = yield* index.queryAll({ spaceIds: [], queues: [{ queueId, spaceId }] });
        expect(remaining.map((row) => row.objectId).sort()).toEqual(objectIds.slice(0, 3));
      }).pipe(Effect.provide(TestLayer)),
    );
  });

  // The query compiler joins `parentId`/`sourceId`/`targetId` to `objectId` within one space, so a
  // reference into another space must not be normalized to an id that may collide there.
  it.effect('fills the normalized id columns for local references only', () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const index = new EntityMetaIndex(sql);
      yield* index.migrate();

      const spaceId = SpaceId.random();
      const otherSpaceId = SpaceId.random();
      const parentId = EntityId.random();
      const sourceId = EntityId.random();
      const targetId = EntityId.random();

      const object: IndexerObject = {
        spaceId,
        queueId: null,
        queueNamespace: null,
        documentId: 'doc-1',
        recordId: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: EntityId.random(),
          [ATTR_TYPE]: TYPE_PERSON,
          [ATTR_PARENT]: EID.make({ entityId: parentId }),
        },
      };
      const relation: IndexerObject = {
        spaceId,
        queueId: null,
        queueNamespace: null,
        documentId: 'doc-1',
        recordId: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: EntityId.random(),
          [ATTR_TYPE]: TYPE_RELATION,
          [ATTR_RELATION_SOURCE]: EID.make({ entityId: sourceId }),
          [ATTR_RELATION_TARGET]: EID.make({ spaceId: otherSpaceId, entityId: targetId }),
        },
      };
      const qualifiedParent: IndexerObject = {
        spaceId,
        queueId: null,
        queueNamespace: null,
        documentId: 'doc-1',
        recordId: null,
        createdAt: null,
        updatedAt: Date.now(),
        data: {
          id: EntityId.random(),
          [ATTR_TYPE]: TYPE_PERSON,
          [ATTR_PARENT]: EID.make({ spaceId, entityId: parentId }),
        },
      };

      yield* index.update([object, relation, qualifiedParent]);

      type NormalizedIds = { parentId: string | null; sourceId: string | null; targetId: string | null };
      const rowFor = (objectId: string) =>
        sql<NormalizedIds>`SELECT parentId, sourceId, targetId FROM objectMeta WHERE objectId = ${objectId}`;

      expect(yield* rowFor(object.data.id)).toEqual([{ parentId, sourceId: null, targetId: null }]);
      expect(yield* rowFor(relation.data.id)).toEqual([{ parentId: null, sourceId, targetId: null }]);
      // A reference qualified with the row's own space is still local.
      expect(yield* rowFor(qualifiedParent.data.id)).toEqual([{ parentId, sourceId: null, targetId: null }]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
