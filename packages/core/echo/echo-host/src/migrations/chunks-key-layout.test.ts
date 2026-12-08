//
// Copyright 2026 DXOS.org
//

import * as A from '@automerge/automerge';
import { Repo } from '@automerge/automerge-repo';
import { SubductionBackend, type SubductionExtensions } from '@automerge/automerge-repo-subduction';
import { createMemorySigner } from '@automerge/subduction';
import * as Effect from 'effect/Effect';
import * as Migrator from 'effect/sql/Migrator';
import { describe, onTestFinished, test } from 'vitest';

import * as RuntimeProvider from '@dxos/effect/RuntimeProvider';
import { invariant } from '@dxos/invariant';

import { documentIdToSedimentreeIdHex } from '../automerge/sedimentree-ids.ts';
import { SqliteStorageAdapter, SUBDUCTION_ROOT } from '../automerge/sqlite-storage-adapter.ts';
import { createTestSqliteRuntime } from '../testing/index.ts';
import { MIGRATIONS, MIGRATIONS_TABLE } from './chunks/index.ts';

const V3_RECORD_KEY = /^subduction\/trees\/([0-9a-f]{64})\/(commits|fragments)\/(signed|blob)\/([0-9a-f]{64})$/;
const V3_ID_KEY = /^subduction\/ids\/([0-9a-f]{64})$/;

/** The family automerge-repo 2.x stored each half of a record under; `-` inside a segment was escaped as `%2D`. */
const V2_FAMILIES: Record<string, string> = {
  'commits/signed': 'commits',
  'commits/blob': 'blobs',
  'fragments/signed': 'fragments',
  'fragments/blob': 'fragment%2Dblobs',
};

/** The key automerge-repo 2.x stored a record or id marker under: `[subduction, <family>, <tree>, <head>]` joined by `-`. */
const toV2Key = (key: string): string => {
  const marker = V3_ID_KEY.exec(key);
  if (marker) {
    return `subduction-ids-${marker[1]}`;
  }
  const record = V3_RECORD_KEY.exec(key);
  invariant(record, `not a v3 Subduction key: ${key}`);
  const [, tree, kind, part, head] = record;
  return `subduction-${V2_FAMILIES[`${kind}/${part}`]}-${tree}-${head}`;
};

const HEAD = 'c'.repeat(64);
const OTHER_HEAD = 'd'.repeat(64);

/** Every chunks migration before `0003_v3_key_layout`: the schema a database 2.x wrote is at. */
const migrateBeforeKeyLayout = Migrator.make({})({
  loader: Migrator.fromRecord({
    '0001_init': MIGRATIONS['0001_init'],
    '0002_subduction_migrations': MIGRATIONS['0002_subduction_migrations'],
  }),
  table: MIGRATIONS_TABLE,
}).pipe(Effect.orDie);

/** Heads per tree, as a fresh 0.29 engine over the rows reports them. */
const headsOf = async (storage: SqliteStorageAdapter) => {
  const backend = new SubductionBackend({ storage });
  try {
    const all = await backend.subduction.getAllHeads();
    return all
      .map(({ id, heads }) => ({ id, heads: [...heads].sort() }))
      .sort((left, right) => (left.id < right.id ? -1 : 1));
  } finally {
    await backend.close();
  }
};

/**
 * Rows a 0.29 engine wrote for two documents: one edited through a Repo (loose commits), one stored as a single
 * fragment. Record bytes are the same in both automerge-repo versions, so these under 2.x keys are what 2.x stored.
 */
const writeV3Rows = async () => {
  const { runtime, dispose } = createTestSqliteRuntime();
  onTestFinished(() => dispose());
  const storage = new SqliteStorageAdapter({ runtime });
  await RuntimeProvider.runPromise(runtime)(storage.migrate);

  const repo = new Repo<SubductionExtensions>({
    backend: new SubductionBackend({ signer: createMemorySigner(), storage }),
  });
  const handle = await repo.create<{ text: string }>({ text: 'one' });
  for (const text of ['two', 'three']) {
    await handle.change((doc) => {
      doc.text = text;
    });
  }
  await repo.flush();
  await repo.shutdown();
  const editedTree = documentIdToSedimentreeIdHex(handle.documentId);

  const fragmentTree = 'f'.repeat(64);
  const fragmentDoc = A.change(A.from({ text: 'fragment' }), (doc) => {
    doc.text = 'fragment edited';
  });
  const backend = new SubductionBackend({ storage });
  const [fragmentHead] = A.getHeads(fragmentDoc);
  await backend.subduction.add(
    fragmentTree,
    { fragments: [{ head: fragmentHead, boundary: [], checkpoints: [], blob: A.save(fragmentDoc) }] },
    { sync: 'localOnly' },
  );
  await backend.flush();
  await backend.close();

  return {
    rows: await storage.loadPrefix(SUBDUCTION_ROOT),
    heads: await headsOf(storage),
    editedTree,
    fragmentTree,
  };
};

/**
 * `0003_v3_key_layout`: the rename from automerge-repo 2.x's encoded Subduction keys to 3.x's paths. Fixtures are
 * synthetic documents and ids.
 */
describe('chunks migration 0003_v3_key_layout', () => {
  test('renames 2.x records to the 3.x layout, so a 0.29 engine loads the same trees', async ({ expect }) => {
    const source = await writeV3Rows();
    const { editedTree, fragmentTree } = source;
    const records = source.rows.filter(([key]) => V3_RECORD_KEY.test(key));
    expect(records.some(([key]) => key.includes('/commits/'))).toBe(true);
    expect(records.some(([key]) => key.includes('/fragments/'))).toBe(true);

    // A database 2.x left behind: every migration before this one applied, the records under 2.x keys.
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());
    const run = RuntimeProvider.runPromise(runtime);
    await run(migrateBeforeKeyLayout);
    const storage = new SqliteStorageAdapter({ runtime });
    const untouched = [
      // Deleted by the `0001_delete_remote_heads` data migration, not renamed.
      `subduction-remote%2Dheads-${editedTree}-peer`,
      // Imported by the `0003_import_classical_documents` data migration, not renamed.
      '4NMNnkMhL8jXrdJ9jamS58PAVdXu-incremental-0123abcd',
      // Not exactly one well-formed record.
      `subduction-commits-${editedTree}`,
      `subduction-commits-${editedTree}-${HEAD}X`,
    ];
    await storage.saveBatch([
      // The fragment tree's marker is missing: an interrupted 2.x save, which the rename must not leave invisible.
      ...source.rows
        .filter(([key]) => key !== `${SUBDUCTION_ROOT}ids/${fragmentTree}`)
        .map(([key, data]): [string, Uint8Array] => [toV2Key(key), V3_ID_KEY.test(key) ? new Uint8Array([1]) : data]),
      // Halves whose partner a 2.x save never wrote.
      [`subduction-commits-${editedTree}-${HEAD}`, new Uint8Array([1])],
      [`subduction-fragment%2Dblobs-${editedTree}-${OTHER_HEAD}`, new Uint8Array([2])],
      ...untouched.map((key): [string, Uint8Array] => [key, new Uint8Array([3])]),
    ]);

    await run(storage.migrate);

    const expectedKeys = [...source.rows.map(([key]) => key), ...untouched].sort();
    expect(await storage.list('')).toEqual(expectedKeys);
    expect(await storage.loadMany(records.map(([key]) => key))).toEqual(records.map(([, data]) => data));
    expect(await headsOf(storage)).toEqual(source.heads);

    const backend = new SubductionBackend({ storage });
    onTestFinished(() => backend.close());
    let loaded = A.init<{ text: string }>();
    for (const blob of await backend.subduction.getBlobs(editedTree)) {
      loaded = A.loadIncremental(loaded, blob);
    }
    expect(loaded.text).toBe('three');
  });

  test('records already in the 3.x layout are left as they are', async ({ expect }) => {
    const source = await writeV3Rows();
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());
    const run = RuntimeProvider.runPromise(runtime);
    const storage = new SqliteStorageAdapter({ runtime });
    await run(migrateBeforeKeyLayout);
    await storage.saveBatch(source.rows);

    await run(storage.migrate);

    expect(await storage.loadPrefix('')).toEqual(source.rows);
  });
});
