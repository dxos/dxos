//
// Copyright 2025 DXOS.org
//

import { Repo } from '@automerge/automerge-repo';
import { SubductionBackend, type SubductionExtensions } from '@automerge/automerge-repo-subduction';
import { createMemorySigner } from '@automerge/subduction';
import * as SqliteClient from '@effect/sql-sqlite-node/SqliteClient';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as ManagedRuntime from 'effect/ManagedRuntime';
import * as Statement from 'effect/sql/Statement';
import { describe, onTestFinished, test } from 'vitest';

import * as RuntimeProvider from '@dxos/effect/RuntimeProvider';
import { invariant } from '@dxos/invariant';

import { documentIdToSedimentreeIdHex } from './sedimentree-ids.ts';
import {
  SqliteStorageAdapter,
  type SqliteStorageCallbacks,
  type StorageAdapterDataMonitor,
  SUBDUCTION_IDS_PREFIX,
  SUBDUCTION_TREES_PREFIX,
  prefixRange,
  sedimentreeIdOfKey,
  sedimentreeKeyPrefixes,
} from './sqlite-storage-adapter.ts';

/** `SQLITE_MAX_VARIABLE_NUMBER` before SQLite 3.32: the lowest limit of any SQLite build the host runs on. */
const OLDEST_BOUND_VARIABLE_LIMIT = 999;

const TREE_A = 'a'.repeat(64);
const TREE_B = 'b'.repeat(64);

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const text = (data: Uint8Array | undefined): string | undefined => data && new TextDecoder().decode(data);

const commitKeys = (tree: string, head: string): [string, string] => [
  `${SUBDUCTION_TREES_PREFIX}${tree}/commits/signed/${head}`,
  `${SUBDUCTION_TREES_PREFIX}${tree}/commits/blob/${head}`,
];

type SetupOptions = {
  callbacks?: SqliteStorageCallbacks;
  monitor?: StorageAdapterDataMonitor;
  transformer?: Statement.Transformer;
};

const setup = async ({ callbacks, monitor, transformer }: SetupOptions = {}) => {
  const base = SqliteClient.layer({ filename: ':memory:' });
  const layer = transformer
    ? base.pipe(Layer.provideMerge(Layer.succeed(Statement.CurrentTransformer, transformer)))
    : base;
  const managed = ManagedRuntime.make(layer.pipe(Layer.orDie));
  const runtime = managed.contextEffect;
  const adapter = new SqliteStorageAdapter({ runtime, callbacks, monitor });
  await RuntimeProvider.runPromise(runtime)(adapter.migrate);
  onTestFinished(() => managed.dispose());
  return adapter;
};

/** Refuses a statement binding more variables than {@link OLDEST_BOUND_VARIABLE_LIMIT}; node's SQLite takes 32766. */
const refuseWideStatements: Statement.Transformer = (statement) =>
  statement.compile()[1].length > OLDEST_BOUND_VARIABLE_LIMIT
    ? Effect.die(new Error(`statement binds more than ${OLDEST_BOUND_VARIABLE_LIMIT} variables`))
    : Effect.succeed(statement);

/** Fails every statement that binds `poison`, so a test can make one write in a group fail. */
const failOn =
  (poison: string): Statement.Transformer =>
  (statement) =>
    statement.compile()[1].includes(poison)
      ? Effect.die(new Error(`refused write of ${poison}`))
      : Effect.succeed(statement);

describe('key helpers', () => {
  test('sedimentreeIdOfKey names the tree of a record or an id marker, and nothing else', ({ expect }) => {
    const [signed, blob] = commitKeys(TREE_A, 'c'.repeat(64));
    expect(sedimentreeIdOfKey(signed)).toBe(TREE_A);
    expect(sedimentreeIdOfKey(blob)).toBe(TREE_A);
    expect(sedimentreeIdOfKey(`${SUBDUCTION_TREES_PREFIX}${TREE_A}/fragments/blob/${'d'.repeat(64)}`)).toBe(TREE_A);
    expect(sedimentreeIdOfKey(`${SUBDUCTION_IDS_PREFIX}${TREE_B}`)).toBe(TREE_B);

    // A tree key cut before its kind carries no record.
    expect(sedimentreeIdOfKey(`${SUBDUCTION_TREES_PREFIX}${TREE_A}`)).toBeUndefined();
    // automerge-repo 2.x keys and classical chunks are outside the Subduction key space.
    expect(sedimentreeIdOfKey(`subduction-ids-${TREE_A}`)).toBeUndefined();
    expect(sedimentreeIdOfKey('4NMNnkMhL8jXrdJ9jamS58PAVdXu-incremental-0123')).toBeUndefined();
  });

  test('sedimentreeKeyPrefixes covers a tree’s records and its id marker', ({ expect }) => {
    expect(sedimentreeKeyPrefixes(TREE_A)).toEqual([
      `${SUBDUCTION_TREES_PREFIX}${TREE_A}/`,
      `${SUBDUCTION_IDS_PREFIX}${TREE_A}`,
    ]);
  });

  test('prefixRange is the smallest half-open range holding every key with the prefix', ({ expect }) => {
    expect(prefixRange('subduction/')).toEqual({ lower: 'subduction/', upper: 'subduction0' });
    expect(prefixRange('a')).toEqual({ lower: 'a', upper: 'b' });
  });
});

describe('SqliteStorageAdapter', () => {
  test('loadMany answers in input order, with undefined for missing keys', async ({ expect }) => {
    const adapter = await setup();
    await adapter.saveBatch([
      ['k1', bytes('one')],
      ['k2', bytes('two')],
    ]);
    const values = await adapter.loadMany(['k2', 'missing', 'k1', 'k2']);
    expect(values.map(text)).toEqual(['two', undefined, 'one', 'two']);
    expect(await adapter.loadMany([])).toEqual([]);
  });

  // node's SQLite hands out Buffers; the engine and automerge compare constructors, so the adapter returns plain arrays.
  test('returns plain Uint8Arrays, not Buffers', async ({ expect }) => {
    const adapter = await setup();
    await adapter.saveBatch([['k', bytes('value')]]);
    const [[, fromPrefix]] = await adapter.loadPrefix('k');
    const [fromMany] = await adapter.loadMany(['k']);
    expect(Object.getPrototypeOf(fromPrefix)).toBe(Uint8Array.prototype);
    expect(Object.getPrototypeOf(fromMany)).toBe(Uint8Array.prototype);
  });

  test('loadMany reads more keys than one statement may bind, in input order', async ({ expect }) => {
    const adapter = await setup({ transformer: refuseWideStatements });
    const keys = Array.from({ length: 2_500 }, (_, index) => `key-${String(index).padStart(5, '0')}`);
    await adapter.saveBatch(keys.map((key) => [key, bytes(key)]));
    const reversed = [...keys].reverse();
    expect((await adapter.loadMany(reversed)).map(text)).toEqual(reversed);

    await adapter.removeBatch(keys.slice(0, 2_000));
    expect(await adapter.list('')).toEqual(keys.slice(2_000));
  });

  test('loadPrefix and list return the keys under a prefix, sorted', async ({ expect }) => {
    const adapter = await setup();
    const [signedA, blobA] = commitKeys(TREE_A, '2'.repeat(64));
    const [signedA1, blobA1] = commitKeys(TREE_A, '1'.repeat(64));
    const [signedB, blobB] = commitKeys(TREE_B, '1'.repeat(64));
    await adapter.saveBatch([
      [signedA, bytes('signedA')],
      [blobB, bytes('blobB')],
      [blobA, bytes('blobA')],
      [signedB, bytes('signedB')],
      [signedA1, bytes('signedA1')],
      [blobA1, bytes('blobA1')],
    ]);

    const treeA = `${SUBDUCTION_TREES_PREFIX}${TREE_A}/`;
    expect(await adapter.list(treeA)).toEqual([blobA1, blobA, signedA1, signedA]);
    expect((await adapter.loadPrefix(treeA)).map(([key, data]) => [key, text(data)])).toEqual([
      [blobA1, 'blobA1'],
      [blobA, 'blobA'],
      [signedA1, 'signedA1'],
      [signedA, 'signedA'],
    ]);
    expect(await adapter.list(`${treeA}commits/signed/`)).toEqual([signedA1, signedA]);
    expect(await adapter.list('')).toHaveLength(6);
    expect(await adapter.list('nothing/')).toEqual([]);
  });

  // The range is exact on the prefix's characters: `/` (0x2f) is followed by `0`, which a hex id can start with.
  test('a prefix ending in a separator does not reach a key that merely shares its text', async ({ expect }) => {
    const adapter = await setup();
    const siblings = ['tree/abc', 'tree/abc0', 'tree/abcd/x', 'tree/abc.', 'tree/ab'];
    await adapter.saveBatch([
      ['tree/abc/record', bytes('wanted')],
      ...siblings.map((key): [string, Uint8Array] => [key, bytes(key)]),
    ]);
    expect(await adapter.list('tree/abc/')).toEqual(['tree/abc/record']);
    await adapter.removeRange('tree/abc/');
    expect(await adapter.list('')).toEqual([...siblings].sort());
  });

  test('removeBatch ignores missing keys; removeRange with an empty prefix removes everything', async ({ expect }) => {
    const adapter = await setup();
    await adapter.saveBatch([
      ['k1', bytes('one')],
      ['k2', bytes('two')],
    ]);
    await adapter.removeBatch(['k1', 'missing']);
    expect(await adapter.list('')).toEqual(['k2']);
    await adapter.removeRange('');
    expect(await adapter.list('')).toEqual([]);
  });

  test('removing a tree’s prefixes deletes its records and marker and leaves other trees', async ({ expect }) => {
    const adapter = await setup();
    const head = 'c'.repeat(64);
    const keysOf = (tree: string) => [`${SUBDUCTION_IDS_PREFIX}${tree}`, ...commitKeys(tree, head)];
    await adapter.saveBatch([...keysOf(TREE_A), ...keysOf(TREE_B)].map((key) => [key, bytes(key)]));

    await adapter.enqueue(
      Effect.forEach(sedimentreeKeyPrefixes(TREE_A), (prefix) => adapter.removeRangeEffect(prefix), { discard: true }),
    );

    expect(await adapter.list('')).toEqual([...keysOf(TREE_B)].sort());
  });

  // The engine's id markers are empty, and an empty array read back from SQLite has no backing store.
  test('stores an empty value, however its array is allocated', async ({ expect }) => {
    const adapter = await setup();
    await adapter.saveBatch([
      ['inline', new Uint8Array(0)],
      ['detached', new Uint8Array(new ArrayBuffer(0))],
    ]);
    const [readBack] = await adapter.loadMany(['inline']);
    invariant(readBack);
    await adapter.saveBatch([['copy', readBack]]);
    expect(await adapter.loadMany(['inline', 'detached', 'copy'])).toEqual([
      new Uint8Array(0),
      new Uint8Array(0),
      new Uint8Array(0),
    ]);
  });

  test('saveBatch replaces existing values', async ({ expect }) => {
    const adapter = await setup();
    await adapter.saveBatch([['k', bytes('old')]]);
    await adapter.saveBatch([['k', bytes('new')]]);
    expect((await adapter.loadMany(['k'])).map(text)).toEqual(['new']);
  });

  test('writes issued together commit in the order they were issued', async ({ expect }) => {
    const adapter = await setup();
    await Promise.all([
      adapter.saveBatch([['a/1', bytes('first')]]),
      adapter.removeBatch(['a/1']),
      adapter.saveBatch([
        ['a/2', bytes('kept')],
        ['b/1', bytes('removed by range')],
      ]),
      adapter.removeRange('b/'),
      adapter.saveBatch([['b/2', bytes('after the range')]]),
    ]);
    expect(await adapter.list('')).toEqual(['a/2', 'b/2']);
  });

  // One transaction per group: a write that fails takes the writes committed with it down too, and none is half done.
  test('a failed group rejects every write in it and rolls back; later writes still commit', async ({ expect }) => {
    const adapter = await setup({ transformer: failOn('poison') });
    const results = await Promise.allSettled([
      adapter.saveBatch([['a', bytes('a')]]),
      adapter.saveBatch([
        ['b', bytes('b')],
        ['poison', bytes('x')],
      ]),
    ]);
    expect(results.map(({ status }) => status)).toEqual(['rejected', 'rejected']);
    expect(await adapter.list('')).toEqual([]);

    await adapter.saveBatch([['c', bytes('c')]]);
    expect(await adapter.list('')).toEqual(['c']);
  });

  test('afterSave reports the trees a committed batch wrote, once per batch', async ({ expect }) => {
    const saved: string[][] = [];
    const adapter = await setup({ callbacks: { afterSave: (treeIds) => saved.push([...treeIds].sort()) } });
    await adapter.saveBatch([
      [`${SUBDUCTION_IDS_PREFIX}${TREE_B}`, new Uint8Array()],
      ...commitKeys(TREE_A, '1'.repeat(64)).map((key): [string, Uint8Array] => [key, bytes(key)]),
      ...commitKeys(TREE_B, '1'.repeat(64)).map((key): [string, Uint8Array] => [key, bytes(key)]),
    ]);
    // Keys outside the Subduction key space name no tree, so a batch of only those reports nothing.
    await adapter.saveBatch([['4NMNnkMhL8jXrdJ9jamS58PAVdXu-incremental-0123', bytes('chunk')]]);
    await adapter.saveBatch([]);
    expect(saved).toEqual([[TREE_A, TREE_B]]);
  });

  test('afterSave is not called for a batch that failed to commit', async ({ expect }) => {
    const saved: string[][] = [];
    const adapter = await setup({
      transformer: failOn(commitKeys(TREE_A, '1'.repeat(64))[1]),
      callbacks: { afterSave: (treeIds) => saved.push([...treeIds]) },
    });
    await expect(
      adapter.saveBatch(commitKeys(TREE_A, '1'.repeat(64)).map((key): [string, Uint8Array] => [key, bytes(key)])),
    ).rejects.toThrow();
    expect(saved).toEqual([]);
    expect(await adapter.list('')).toEqual([]);
  });

  test('a re-sent identical record is not written again, while a differing one replaces it', async ({ expect }) => {
    const saved: string[][] = [];
    const adapter = await setup({ callbacks: { afterSave: (treeIds) => saved.push([...treeIds]) } });
    const [signedKey, blobKey] = commitKeys(TREE_A, '1'.repeat(64));
    const record: [string, Uint8Array][] = [
      [`${SUBDUCTION_IDS_PREFIX}${TREE_A}`, new Uint8Array()],
      [signedKey, bytes('signed by alice')],
      [blobKey, bytes('blob')],
    ];
    await adapter.saveBatch(record);
    await adapter.saveBatch(record);
    expect(saved).toEqual([[TREE_A]]);

    await adapter.saveBatch([...record.slice(0, 1), [signedKey, bytes('signed by bob')], ...record.slice(2)]);
    expect(saved).toEqual([[TREE_A], [TREE_A]]);
    expect((await adapter.loadMany([signedKey, blobKey])).map(text)).toEqual(['signed by bob', 'blob']);
  });

  test('reports stored and loaded bytes to the monitor', async ({ expect }) => {
    const recorded = { stored: 0, loaded: 0 };
    const adapter = await setup({
      monitor: {
        recordBytesStored: (count) => (recorded.stored += count),
        recordBytesLoaded: (count) => (recorded.loaded += count),
        recordLoadDuration: () => {},
        recordStoreDuration: () => {},
      },
    });
    await adapter.saveBatch([
      ['k1', new Uint8Array(3)],
      ['k2', new Uint8Array(5)],
    ]);
    await adapter.loadMany(['k1', 'missing']);
    await adapter.loadPrefix('k');
    expect(recorded).toEqual({ stored: 8, loaded: 3 + 8 });
  });

  // The adapter's contract is the one `StorageBridge` relies on; a document round trip exercises every call it makes.
  test('a document written by one Subduction backend loads through another over the same rows', async ({ expect }) => {
    const saved = new Set<string>();
    const adapter = await setup({ callbacks: { afterSave: (treeIds) => treeIds.forEach((id) => saved.add(id)) } });
    const signer = createMemorySigner();

    const writer = new Repo<SubductionExtensions>({ backend: new SubductionBackend({ signer, storage: adapter }) });
    const handle = await writer.create<{ text: string }>({ text: 'one' });
    await handle.change((doc) => {
      doc.text = 'two';
    });
    await writer.flush();
    const heads = handle.heads();
    await writer.shutdown();

    const treeId = documentIdToSedimentreeIdHex(handle.documentId);
    expect([...saved]).toEqual([treeId]);
    expect(await adapter.list(SUBDUCTION_IDS_PREFIX)).toEqual([`${SUBDUCTION_IDS_PREFIX}${treeId}`]);

    const reader = new Repo<SubductionExtensions>({ backend: new SubductionBackend({ signer, storage: adapter }) });
    onTestFinished(() => reader.shutdown());
    const loaded = await reader.find<{ text: string }>(handle.documentId);
    expect(loaded.doc()?.text).toBe('two');
    expect(loaded.heads()).toEqual(heads);
  });
});
