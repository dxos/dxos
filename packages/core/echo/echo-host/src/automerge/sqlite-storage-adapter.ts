//
// Copyright 2025 DXOS.org
//

import { type SubductionStorageAdapterInterface } from '@automerge/automerge-repo-subduction';
import * as Effect from 'effect/Effect';
import * as Migrator from 'effect/sql/Migrator';
import * as SqlClient from 'effect/sql/SqlClient';
import type * as SqlError from 'effect/sql/SqlError';

import * as RuntimeProvider from '@dxos/effect/RuntimeProvider';
import { SQL_MAX_BOUND_VARIABLES } from '@dxos/index-core';
import { arraysEqual, countWork } from '@dxos/util';

import { MIGRATIONS, MIGRATIONS_TABLE } from '../migrations/chunks/index.ts';

export interface StorageAdapterDataMonitor {
  recordBytesStored(count: number): void;
  recordBytesLoaded(count: number): void;
  recordLoadDuration(durationMs: number): void;
  recordStoreDuration(durationMs: number): void;
}

export type SqliteStorageAdapterProps = {
  runtime: RuntimeProvider.RuntimeProvider<SqlClient.SqlClient>;
  callbacks?: SqliteStorageCallbacks;
  monitor?: StorageAdapterDataMonitor;
};

export type SqliteStorageCallbacks = {
  /**
   * The sedimentree ids a committed batch wrote records for. Every write the Subduction engine makes, local or
   * replicated, passes through {@link SqliteStorageAdapter.saveBatch}, so this is the one change feed for stored
   * documents. Called after the commit; must not call back into the engine synchronously.
   */
  afterSave?(treeIds: ReadonlySet<string>): void;
};

/** Root of the key space the Subduction backend owns; see `StorageBridge` in `@automerge/automerge-repo-subduction`. */
export const SUBDUCTION_ROOT = 'subduction/';

/** Prefix of a tree's id marker, `subduction/ids/<tree>`. */
export const SUBDUCTION_IDS_PREFIX = `${SUBDUCTION_ROOT}ids/`;

/** Prefix of a tree's records, `subduction/trees/<tree>/{commits,fragments}/{signed,blob}/<head>`. */
export const SUBDUCTION_TREES_PREFIX = `${SUBDUCTION_ROOT}trees/`;

/** Every key prefix one tree's data lives under, for a caller that removes a document outright. */
export const sedimentreeKeyPrefixes = (treeId: string): string[] => [
  `${SUBDUCTION_TREES_PREFIX}${treeId}/`,
  `${SUBDUCTION_IDS_PREFIX}${treeId}`,
];

/** The tree a backend key belongs to, or undefined for a key outside the Subduction key space. */
export const sedimentreeIdOfKey = (key: string): string | undefined => {
  if (key.startsWith(SUBDUCTION_TREES_PREFIX)) {
    const end = key.indexOf('/', SUBDUCTION_TREES_PREFIX.length);
    return end === -1 ? undefined : key.slice(SUBDUCTION_TREES_PREFIX.length, end);
  }
  if (key.startsWith(SUBDUCTION_IDS_PREFIX)) {
    return key.slice(SUBDUCTION_IDS_PREFIX.length);
  }
  return undefined;
};

/** Counter per record kind, the fourth key segment: `subduction/trees/<tree>/<kind>/...`. */
const SAVE_COUNTERS: Record<string, string> = {
  commits: 'automerge.commitSaves',
  fragments: 'automerge.fragmentSaves',
};

const countSave = (key: string, bytes: number): void => {
  const kind = key.startsWith(SUBDUCTION_TREES_PREFIX) ? key.split('/')[3] : undefined;
  countWork(SAVE_COUNTERS[kind ?? ''] ?? 'automerge.otherSaves');
  countWork('automerge.saveBytes', bytes);
};

/** Keys per `IN (...)` statement, which binds nothing else: Durable Object SQLite caps a statement's variables. */
const LOAD_MANY_CHUNK = SQL_MAX_BOUND_VARIABLES;

/**
 * SQLite-backed storage for the Subduction backend, in the `automerge_chunks` table. Keys are the backend's own
 * ASCII strings, so a prefix is a key range and SQLite's BINARY order is the sorted order the interface requires.
 */
export class SqliteStorageAdapter implements SubductionStorageAdapterInterface {
  readonly #runtime: RuntimeProvider.RuntimeProvider<SqlClient.SqlClient>;
  readonly #callbacks?: SqliteStorageCallbacks;
  readonly #monitor?: StorageAdapterDataMonitor;

  /** Writes waiting for the next group commit. */
  #pendingWrites: PendingWrite[] = [];
  /** The running group-commit loop, while there is one. */
  #draining: Promise<void> | undefined;

  constructor({ runtime, callbacks, monitor }: SqliteStorageAdapterProps) {
    this.#runtime = runtime;
    this.#callbacks = callbacks;
    this.#monitor = monitor;
  }

  /** The SQL runtime the chunks live in, for the data migrations that run beside them. */
  get runtime(): RuntimeProvider.RuntimeProvider<SqlClient.SqlClient> {
    return this.#runtime;
  }

  /**
   * Applies any migrations this database has not recorded yet.
   */
  readonly migrate: Effect.Effect<void, SqlError.SqlError, SqlClient.SqlClient> = Migrator.make({})({
    loader: Migrator.fromRecord(MIGRATIONS),
    table: MIGRATIONS_TABLE,
  }).pipe(
    // A malformed bundled manifest is a defect, not something a caller can recover from.
    Effect.catchTag('MigrationError', (error) => Effect.die(error)),
    Effect.asVoid,
    Effect.withSpan('SqliteStorageAdapter.migrate'),
  );

  async loadMany(keys: readonly string[]): Promise<(Uint8Array | undefined)[]> {
    if (keys.length === 0) {
      return [];
    }
    const startMs = Date.now();
    const rows = await this.#run(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const found: { key: string; data: Uint8Array }[] = [];
        for (let index = 0; index < keys.length; index += LOAD_MANY_CHUNK) {
          const chunk = keys.slice(index, index + LOAD_MANY_CHUNK);
          found.push(
            ...(yield* sql<{ key: string; data: Uint8Array }>`
              SELECT key, data FROM automerge_chunks WHERE key IN ${sql.in(chunk)}
            `),
          );
        }
        return found;
      }),
    );
    const byKey = new Map(rows.map((row) => [row.key, toUint8Array(row.data)]));
    const values = keys.map((key) => byKey.get(key));
    this.#recordLoad(values, startMs);
    return values;
  }

  async loadPrefix(prefix: string): Promise<[key: string, data: Uint8Array][]> {
    const startMs = Date.now();
    const rows = await this.#run(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        if (prefix === '') {
          return yield* sql<{ key: string; data: Uint8Array }>`SELECT key, data FROM automerge_chunks ORDER BY key`;
        }
        const { lower, upper } = prefixRange(prefix);
        return yield* sql<{ key: string; data: Uint8Array }>`
          SELECT key, data FROM automerge_chunks WHERE key >= ${lower} AND key < ${upper} ORDER BY key
        `;
      }),
    );
    const entries = rows.map((row): [string, Uint8Array] => [row.key, toUint8Array(row.data)]);
    countWork('automerge.rangeLoads');
    this.#recordLoad(
      entries.map(([, data]) => data),
      startMs,
    );
    return entries;
  }

  async list(prefix: string): Promise<string[]> {
    const rows = await this.#run(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        if (prefix === '') {
          return yield* sql<{ key: string }>`SELECT key FROM automerge_chunks ORDER BY key`;
        }
        const { lower, upper } = prefixRange(prefix);
        return yield* sql<{ key: string }>`
          SELECT key FROM automerge_chunks WHERE key >= ${lower} AND key < ${upper} ORDER BY key
        `;
      }),
    );
    return rows.map((row) => row.key);
  }

  async saveBatch(entries: readonly [key: string, data: Uint8Array][]): Promise<void> {
    if (entries.length === 0) {
      return;
    }
    const startMs = Date.now();
    let written: readonly (readonly [string, Uint8Array])[] = [];
    // Compared inside the group commit, so a queued write to the same key cannot land between the read and the write.
    await this.enqueue(
      Effect.gen(function* () {
        written = yield* entriesToWrite(entries);
        yield* upsertChunks(written);
      }),
    );
    let bytesStored = 0;
    const treeIds = new Set<string>();
    for (const [key, data] of written) {
      bytesStored += data.byteLength;
      countSave(key, data.byteLength);
      const treeId = sedimentreeIdOfKey(key);
      if (treeId !== undefined) {
        treeIds.add(treeId);
      }
    }
    this.#monitor?.recordBytesStored(bytesStored);
    this.#monitor?.recordStoreDuration(Date.now() - startMs);
    if (treeIds.size > 0) {
      this.#callbacks?.afterSave?.(treeIds);
    }
  }

  async removeBatch(keys: readonly string[]): Promise<void> {
    if (keys.length === 0) {
      return;
    }
    countWork('automerge.chunkRemoves', keys.length);
    await this.enqueue(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        for (let index = 0; index < keys.length; index += LOAD_MANY_CHUNK) {
          yield* sql`DELETE FROM automerge_chunks WHERE key IN ${sql.in(keys.slice(index, index + LOAD_MANY_CHUNK))}`;
        }
      }),
    );
  }

  async removeRange(prefix: string): Promise<void> {
    await this.enqueue(this.removeRangeEffect(prefix));
  }

  /**
   * {@link removeRange} as an effect, so a caller deleting the several ranges a document spans can pass them to
   * {@link enqueue} as one write.
   */
  removeRangeEffect(prefix: string): Effect.Effect<void, SqlError.SqlError, SqlClient.SqlClient> {
    return Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      if (prefix === '') {
        yield* sql`DELETE FROM automerge_chunks`;
        return;
      }
      const { lower, upper } = prefixRange(prefix);
      yield* sql`DELETE FROM automerge_chunks WHERE key >= ${lower} AND key < ${upper}`;
    }).pipe(Effect.withSpan('SqliteStorageAdapter.removeRange'));
  }

  /**
   * Queues a write for the next group commit and resolves once it is committed.
   *
   * A flush stores every dirty document at once, and one transaction per write made each a separate WAL commit:
   * thousands of them, long enough to time out the flush RPC. Writes that arrive together share one transaction and
   * run in the order they were issued, so a removal never overtakes an earlier save. Any other write to these chunks
   * must go through here for the same reason.
   */
  enqueue(write: Effect.Effect<void, SqlError.SqlError, SqlClient.SqlClient>): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.#pendingWrites.push({ write, resolve, reject });
      this.#draining ??= this.#drain();
    });
  }

  async #drain(): Promise<void> {
    // Yields first so the writes a flush issues in the same tick join one group.
    await Promise.resolve();
    while (this.#pendingWrites.length > 0) {
      const group = this.#pendingWrites.splice(0);
      try {
        await this.#run(
          Effect.gen(function* () {
            const sql = yield* SqlClient.SqlClient;
            yield* sql.withTransaction(Effect.forEach(group, ({ write }) => write, { discard: true }));
          }),
        );
        for (const { resolve } of group) {
          resolve();
        }
      } catch (error) {
        for (const { reject } of group) {
          reject(error);
        }
      }
    }
    this.#draining = undefined;
  }

  #run<A>(effect: Effect.Effect<A, SqlError.SqlError, SqlClient.SqlClient>): Promise<A> {
    return RuntimeProvider.runPromise(this.#runtime)(effect);
  }

  #recordLoad(values: readonly (Uint8Array | undefined)[], startMs: number): void {
    let bytesLoaded = 0;
    let count = 0;
    for (const value of values) {
      if (value) {
        bytesLoaded += value.byteLength;
        count++;
      }
    }
    countWork('automerge.chunkLoads', count);
    countWork('automerge.loadBytes', bytesLoaded);
    this.#monitor?.recordBytesLoaded(bytesLoaded);
    this.#monitor?.recordLoadDuration(Date.now() - startMs);
  }
}

type PendingWrite = {
  write: Effect.Effect<void, SqlError.SqlError, SqlClient.SqlClient>;
  resolve: () => void;
  reject: (error: unknown) => void;
};

/**
 * The entries whose stored bytes are missing or differ. A peer re-sends records this host already holds, once per
 * concurrent sync round, and rewriting one would announce the tree as changed and re-index it for nothing.
 */
const entriesToWrite = (
  entries: readonly (readonly [string, Uint8Array])[],
): Effect.Effect<readonly (readonly [string, Uint8Array])[], SqlError.SqlError, SqlClient.SqlClient> =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const keys = Array.from(new Set(entries.map(([key]) => key)));
    const stored = new Map<string, Uint8Array>();
    for (let index = 0; index < keys.length; index += LOAD_MANY_CHUNK) {
      const rows = yield* sql<{ key: string; data: Uint8Array }>`
        SELECT key, data FROM automerge_chunks WHERE key IN ${sql.in(keys.slice(index, index + LOAD_MANY_CHUNK))}
      `;
      for (const row of rows) {
        stored.set(row.key, toUint8Array(row.data));
      }
    }
    return entries.filter(([key, data]) => {
      const current = stored.get(key);
      return current === undefined || !arraysEqual(current, data);
    });
  });

const upsertChunks = (
  entries: readonly (readonly [string, Uint8Array])[],
): Effect.Effect<void, SqlError.SqlError, SqlClient.SqlClient> =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    for (const [key, data] of entries) {
      // node:sqlite binds a zero-length array without a backing store as NULL, which `data NOT NULL` refuses.
      yield* sql`INSERT OR REPLACE INTO automerge_chunks (key, data) VALUES (${key}, coalesce(${data}, x''))`;
    }
  });

/** Coerces a value to a plain Uint8Array (Buffer is a subclass in Node.js but not identical). */
const toUint8Array = (value: Uint8Array): Uint8Array =>
  value instanceof Uint8Array && value.constructor === Uint8Array
    ? value
    : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);

/**
 * Half-open bounds selecting exactly the keys that start with `prefix`. Exact because backend keys are ASCII:
 * incrementing the last character is the smallest string greater than every key with the prefix.
 */
export const prefixRange = (prefix: string): { lower: string; upper: string } => ({
  lower: prefix,
  upper: prefix.slice(0, -1) + String.fromCharCode(prefix.charCodeAt(prefix.length - 1) + 1),
});
