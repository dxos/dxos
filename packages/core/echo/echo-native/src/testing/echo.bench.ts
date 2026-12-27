//
// Copyright 2026 DXOS.org
//

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'vitest';

import { type Database, Feed, Filter, Obj, Query } from '@dxos/echo';
import { EchoTestBuilder as SqliteTestBuilder, createTmpPath as sqliteTmpPath } from '@dxos/echo-sqlite/testing';
import { TestSchema } from '@dxos/echo/testing';

import { EchoTestBuilder as NativeTestBuilder, createTmpPath as nativeTmpPath } from './echo-test-builder.ts';

/** The database surface the benches use, which both engines provide. */
type EchoDatabase = Pick<Database.Database, 'add' | 'remove' | 'flush' | 'query' | 'removeFeedItemsByIds'>;

// echo-sqlite's `echo.bench.ts` run against both engines in one process, so the numbers compare:
// the same operations through the ECHO API, over automerge objects and feed objects. echo-sqlite runs on a SQLite file in the OS temp dir; echo-native on an in-memory file and on a
// real file reached through `node:wasi`.
const parseBenchCount = (envVar: string, fallback: number): number => {
  const value = Number(process.env[envVar] ?? fallback);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${envVar} must be a positive integer, got ${value}`);
  }
  return value;
};

const SEED_COUNT = parseBenchCount('ECHO_BENCH_SEED_COUNT', 200);
// Sized past what tinybench's 1s time floor could plausibly consume even after a large speedup,
// since a no-op past the pool's end (see the delete bench's exhaustion guard) would otherwise be
// counted as delete throughput and skew the reported hz.
const DELETE_POOL = parseBenchCount('ECHO_BENCH_DELETE_POOL', 1_000);
// `insert (batched)` shares one flush across a batch, since flushing per item forces an RPC/index
// round trip that batching avoids.
const BATCH_SIZE = parseBenchCount('ECHO_BENCH_BATCH_SIZE', 20);
const BENCH_OPTIONS = { time: 1_000 };

type Variant = {
  insert: (value: number) => Promise<TestSchema.Expando>;
  insertBatch: (values: number[]) => Promise<TestSchema.Expando[]>;
  scope: (filter: Filter.Any) => Query.Any;
  remove: (obj: TestSchema.Expando) => Promise<void>;
};

/**
 * Registers the shared insert/select/update/delete benches against whatever `makeVariant` builds.
 * Neither `beforeAll` nor `beforeEach` is guaranteed to resolve before a bench's first (warmup)
 * call with vitest's experimental `bench()` API (verified directly), so setup is a memoized lazy
 * singleton every bench awaits first — the one-time cost lands in that discarded warmup call, which
 * the reported min/max below (no outlier) confirm.
 */
const defineOperationBenches = (
  makeVariant: (db: EchoDatabase, feed: Feed.Feed) => Variant,
  ensureEcho: () => Promise<{ db: EchoDatabase; feed: Feed.Feed }>,
): void => {
  type SeedState = { seeded: TestSchema.Expando[]; deletePool: TestSchema.Expando[] };
  let seedPromise: Promise<SeedState> | undefined;
  let insertCounter = 0;
  let batchInsertCounter = 0;
  let deleteCounter = 0;

  const ensureSeed = (): Promise<SeedState> => {
    if (!seedPromise) {
      seedPromise = (async () => {
        const { db, feed } = await ensureEcho();
        const variant = makeVariant(db, feed);
        const seeded: TestSchema.Expando[] = [];
        for (let index = 0; index < SEED_COUNT; index++) {
          seeded.push(await variant.insert(index));
        }
        const deletePool: TestSchema.Expando[] = [];
        for (let index = 0; index < DELETE_POOL; index++) {
          deletePool.push(await variant.insert(20_000_000 + index));
        }
        return { seeded, deletePool };
      })();
    }
    return seedPromise;
  };

  test('insert', async ({ bench }) => {
    await bench('insert', async () => {
      const { db, feed } = await ensureEcho();
      await makeVariant(db, feed).insert(10_000_000 + insertCounter++);
    }).run(BENCH_OPTIONS);
  });

  // hz below is batches/sec (one invocation inserts BATCH_SIZE objects), not items/sec — divide
  // the reported mean by BATCH_SIZE to compare against `insert`'s per-item latency.
  test(`insert (batched x${BATCH_SIZE}, single flush)`, async ({ bench }) => {
    await bench(`insert (batched x${BATCH_SIZE}, single flush)`, async () => {
      const { db, feed } = await ensureEcho();
      const base = 30_000_000 + batchInsertCounter;
      batchInsertCounter += BATCH_SIZE;
      const values = Array.from({ length: BATCH_SIZE }, (unusedValue, index) => base + index);
      await makeVariant(db, feed).insertBatch(values);
    }).run(BENCH_OPTIONS);
  });

  test('select (point, by id)', async ({ bench }) => {
    await bench('select (point, by id)', async () => {
      const { db, feed } = await ensureEcho();
      const { seeded } = await ensureSeed();
      const obj = seeded[Math.floor(Math.random() * seeded.length)];
      await db.query(makeVariant(db, feed).scope(Filter.id(obj.id))).run();
    }).run(BENCH_OPTIONS);
  });

  test('select (filtered scan)', async ({ bench }) => {
    await bench('select (filtered scan)', async () => {
      const { db, feed } = await ensureEcho();
      await ensureSeed();
      const lo = Math.floor(Math.random() * SEED_COUNT * 0.9);
      const range = Filter.and(
        Filter.type(TestSchema.Expando),
        Filter.props({ value: Filter.between(lo, lo + SEED_COUNT / 10) }),
      );
      await db.query(makeVariant(db, feed).scope(range)).run();
    }).run(BENCH_OPTIONS);
  });

  test('update (point, by id)', async ({ bench }) => {
    await bench('update (point, by id)', async () => {
      const { db } = await ensureEcho();
      const { seeded } = await ensureSeed();
      const obj = seeded[Math.floor(Math.random() * seeded.length)];
      Obj.update(obj, (obj) => {
        obj.value = Math.floor(Math.random() * 1_000_000);
      });
      await db.flush();
    }).run(BENCH_OPTIONS);
  });

  test('delete (point, by id)', async ({ bench }) => {
    await bench('delete (point, by id)', async () => {
      const { db, feed } = await ensureEcho();
      const { deletePool } = await ensureSeed();
      // The pool is finite; a bench can outrun it once warmup iterations are included.
      if (deleteCounter >= deletePool.length) {
        return;
      }
      const obj = deletePool[deleteCounter++];
      await makeVariant(db, feed).remove(obj);
    }).run(BENCH_OPTIONS);
  });
};

const engines = [
  { name: 'echo-sqlite (file)', makeBuilder: () => new SqliteTestBuilder(), tmpPath: sqliteTmpPath },
  { name: 'echo-native (memory)', makeBuilder: () => new NativeTestBuilder(), tmpPath: nativeTmpPath },
] as const;

/**
 * The engine on a real file, through `node:wasi`: opt-in with `ECHO_NATIVE_FILE=1` and `--pool=threads`,
 * since Node's experimental WASI crashes the worker under the default forks pool.
 */
const fileEngine = {
  name: 'echo-native (file)',
  makeBuilder: () => new NativeTestBuilder({ directory: mkdtempSync(join(tmpdir(), 'echo-native-bench-')) }),
  tmpPath: nativeTmpPath,
} as const;

for (const { name, makeBuilder, tmpPath } of process.env.ECHO_NATIVE_FILE ? [...engines, fileEngine] : engines) {
  describe(name, { tags: ['manual'], timeout: 300_000 }, () => {
    type EchoState = { db: EchoDatabase; feed: Feed.Feed };
    let echoPromise: Promise<EchoState> | undefined;

    // One database per engine, shared by both object kinds, as in echo-sqlite's bench.
    const ensureEcho = (): Promise<EchoState> => {
      if (!echoPromise) {
        echoPromise = (async () => {
          const storagePath = tmpPath();
          process.once('exit', () => {
            try {
              rmSync(storagePath, { recursive: true, force: true });
            } catch {
              // Best-effort: the builder's close is async and cannot run from a sync exit handler.
            }
          });
          const builder = await makeBuilder().open();
          const peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Expando], storagePath });
          const db = await peer.createDatabase();
          const feed = db.add(Feed.make({ name: 'bench' }));
          await db.flush();
          return { db, feed };
        })();
      }
      return echoPromise;
    };

    describe('automerge object', () => {
      defineOperationBenches(
        (db) => ({
          insert: async (value) => {
            const obj = db.add(Obj.make(TestSchema.Expando, { value, label: `label-${value}` }));
            await db.flush();
            return obj;
          },
          insertBatch: async (values) => {
            const objs = values.map((value) =>
              db.add(Obj.make(TestSchema.Expando, { value, label: `label-${value}` })),
            );
            await db.flush();
            return objs;
          },
          scope: (filter) => Query.select(filter),
          remove: async (obj) => {
            db.remove(obj);
            await db.flush();
          },
        }),
        ensureEcho,
      );
    });

    describe('feed object', () => {
      defineOperationBenches(
        (db, feed) => ({
          insert: async (value) => {
            const obj = db.add(Obj.make(TestSchema.Expando, { value, label: `label-${value}` }), { to: feed });
            await db.flush();
            return obj;
          },
          insertBatch: async (values) => {
            const objs = values.map((value) =>
              db.add(Obj.make(TestSchema.Expando, { value, label: `label-${value}` }), { to: feed }),
            );
            await db.flush();
            return objs;
          },
          scope: (filter) => Query.select(filter).from(feed),
          remove: async (obj) => {
            await db.removeFeedItemsByIds(feed, [obj.id]);
            await db.flush();
          },
        }),
        ensureEcho,
      );
    });
  });
}
