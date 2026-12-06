//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Filter, Obj, Query } from '@dxos/echo';
import { type QueryAST } from '@dxos/echo-protocol';
import { TestSchema } from '@dxos/echo/testing';

import { EchoTestBuilder } from '../testing/index.ts';

/** Charged to every run of the slow query; with the default factor of 4 it debounces for 2 s. */
const SLOW_COST = 500;

/** Typenames as they appear in a query AST, which identify the two queries to the cost hook. */
const FAST_TYPENAME = 'com.example.type.person';
const SLOW_TYPENAME = 'com.example.type.organization';

describe('cost-proportional live query debounce', () => {
  test('a slow query coalesces invalidations while a fast one keeps re-running', async ({ expect }) => {
    // Runs counted on the host, since the client merges local writes into results before any re-run.
    const runs = { fast: 0, slow: 0 };
    const cost = (query: QueryAST.Query): number => {
      const json = JSON.stringify(query);
      if (json.includes(SLOW_TYPENAME)) {
        runs.slow++;
        return SLOW_COST;
      }
      if (json.includes(FAST_TYPENAME)) {
        runs.fast++;
      }
      // Measured time would make the fast query's debounce depend on the machine.
      return 0;
    };

    const builder = new EchoTestBuilder();
    await builder.open();
    try {
      const peer = await builder.createPeer({
        types: [TestSchema.Person, TestSchema.Organization],
        queryDebounce: { cost },
      });
      const db = await peer.createDatabase();
      const unsubscribeFast = db.query(Filter.type(TestSchema.Person)).subscribe();
      const unsubscribeSlow = db.query(Filter.type(TestSchema.Organization)).subscribe();
      try {
        // A first result is never debounced.
        await expect.poll(() => runs.fast > 0 && runs.slow > 0).toBe(true);

        // Each write invalidates both queries; wait for the fast one to re-run on the host before the next.
        const slowBefore = runs.slow;
        for (let index = 0; index < 5; index++) {
          const fastBefore = runs.fast;
          db.add(Obj.make(TestSchema.Person, { name: `person-${index}` }));
          db.add(Obj.make(TestSchema.Organization, { name: `org-${index}` }));
          await db.flush({ indexes: false });
          await expect.poll(() => runs.fast, { timeout: 1_500 }).toBeGreaterThan(fastBefore);
        }
        // At most one re-run inside a single debounce window: the one the first write may have caught.
        expect(runs.slow - slowBefore).toBeLessThanOrEqual(1);

        // The deferred invalidation is not lost: the slow query re-runs once its window closes.
        const slowAfterWrites = runs.slow;
        await expect.poll(() => runs.slow, { timeout: 5_000 }).toBeGreaterThan(slowAfterWrites);

        // Flushing indexes waits for query updates, so it runs a debounced query immediately.
        db.add(Obj.make(TestSchema.Organization, { name: 'flushed' }));
        const slowBeforeFlush = runs.slow;
        await db.flush({ indexes: true });
        expect(runs.slow).toBeGreaterThan(slowBeforeFlush);
      } finally {
        unsubscribeFast();
        unsubscribeSlow();
      }
    } finally {
      await builder.close();
    }
  });

  test('a low-priority query runs after the batch and is paced even when cheap', async ({ expect }) => {
    const minInterval = 2_000;
    // Host runs in order, stamped when each finished; the stamps keep the assertions independent of machine speed.
    const runs: { kind: string; at: number }[] = [];
    const cost = (query: QueryAST.Query): number => {
      const json = JSON.stringify(query);
      const kind = json.includes(SLOW_TYPENAME) ? 'low' : json.includes(FAST_TYPENAME) ? 'normal' : 'other';
      runs.push({ kind, at: performance.now() });
      return 0;
    };
    const count = (kind: string, after = -Infinity) => runs.filter((run) => run.kind === kind && run.at > after).length;

    const builder = new EchoTestBuilder();
    await builder.open();
    try {
      const peer = await builder.createPeer({
        types: [TestSchema.Person, TestSchema.Organization],
        queryDebounce: { cost, lowPriority: { minInterval } },
      });
      const db = await peer.createDatabase();
      const unsubscribeLow = db
        .query(Query.select(Filter.type(TestSchema.Organization)).options({ priority: 'low' }))
        .subscribe();
      const unsubscribeNormal = db.query(Filter.type(TestSchema.Person)).subscribe();
      try {
        await expect.poll(() => count('normal') > 0 && count('low') > 0).toBe(true);
        // Subscribed first, yet its first run waits for the normal query's.
        const kinds = runs.map((run) => run.kind);
        expect(kinds.indexOf('normal')).toBeLessThan(kinds.indexOf('low'));

        // A zero-cost normal query re-runs on every write; the low-priority one runs at most once per `minInterval`.
        const writesStart = performance.now();
        let lastWriteAt = writesStart;
        for (let index = 0; index < 5; index++) {
          const normalBefore = count('normal');
          db.add(Obj.make(TestSchema.Person, { name: `person-${index}` }));
          db.add(Obj.make(TestSchema.Organization, { name: `org-${index}` }));
          lastWriteAt = performance.now();
          await db.flush({ indexes: false });
          await expect.poll(() => count('normal'), { timeout: 1_500 }).toBeGreaterThan(normalBefore);
        }
        const windows = Math.floor((performance.now() - writesStart) / minInterval);
        expect(count('low', writesStart)).toBeLessThanOrEqual(1 + windows);
        expect(count('normal', writesStart)).toBeGreaterThanOrEqual(5);

        // The last write is not lost: the low-priority query runs again once its window closes.
        await expect.poll(() => count('low', lastWriteAt), { timeout: minInterval + 3_000 }).toBeGreaterThan(0);
      } finally {
        unsubscribeLow();
        unsubscribeNormal();
      }
    } finally {
      await builder.close();
    }
  });
});
