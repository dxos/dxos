//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Queue from 'effect/Queue';
import * as SqlClient from 'effect/sql/SqlClient';
import * as TestClock from 'effect/testing/TestClock';
import { readdirSync } from 'node:fs';

import * as SqlService from '@dxos/compute/SqlService';
import { SqlMigrations } from '@dxos/sql-sqlite';
import { layerMemory } from '@dxos/sql-sqlite/Platform';

import { SupportForbiddenError, SupportSubmitError } from '../errors.ts';
import init from '../migrations/report-outbox/0001_init.sql?raw';
import { MIGRATIONS } from '../migrations/report-outbox/index.ts';
import * as OutboxStore from './OutboxStore.ts';
import * as ReportOutbox from './ReportOutbox.ts';

const payload: OutboxStore.Payload = {
  title: 'Sidebar flickers',
  body: 'On reload.',
  severity: 'High priority',
  labels: ['Composer Feedback Form'],
  includeLogs: true,
  did: 'did:dx:me',
  session: { distinctId: 'me', widgetSessionId: 'w-1' },
};

const filed = { reportId: 'r-1', issueId: 'i-1', issueIdentifier: 'DX-1', issueUrl: 'https://linear.test/DX-1' };

const TestLayer = OutboxStore.layer.pipe(Layer.provide(SqlService.layerGuarded), Layer.provide(layerMemory));

type Attempt = {
  entry: OutboxStore.Entry;
  save: Parameters<ReportOutbox.ReportOutboxOptions['deliver']>[1];
  reply: Deferred.Deferred<typeof filed, SupportSubmitError | SupportForbiddenError>;
};

/** An outbox whose deliveries the test answers one by one, over the ambient database. */
const setup = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const attempts = yield* Queue.unbounded<Attempt>();
  const outcomes = yield* Queue.unbounded<string>();
  /** Progress of the first attempt only. */
  const steps = yield* Queue.unbounded<string>();
  const start = ReportOutbox.make({
    database: Layer.succeed(SqlClient.SqlClient, sql),
    deliver: (entry, save) =>
      Effect.gen(function* () {
        const reply = yield* Deferred.make<typeof filed, SupportSubmitError | SupportForbiddenError>();
        yield* Queue.offer(attempts, { entry, save, reply });
        return yield* Deferred.await(reply);
      }),
    onStarted: () => Queue.offer(steps, 'started').pipe(Effect.asVoid),
    onDelayed: () => Queue.offer(steps, 'delayed').pipe(Effect.asVoid),
    onFiled: (_, { issueIdentifier }) => Queue.offer(outcomes, issueIdentifier).pipe(Effect.asVoid),
    onRefused: () => Queue.offer(outcomes, 'refused').pipe(Effect.asVoid),
  });
  const count = sql<{ count: number }>`SELECT COUNT(*) AS count FROM support_report`.pipe(
    Effect.map(([row]) => row.count),
  );
  return { start, attempts, outcomes, steps, count };
});

describe('ReportOutbox', () => {
  it.effect('stores the report before it is sent, and clears it once filed', () =>
    Effect.gen(function* () {
      const { start, attempts, outcomes, count } = yield* setup;
      const outbox = yield* start;
      yield* outbox.enqueue({ payload });
      const { entry, reply } = yield* Queue.take(attempts);
      expect(entry.payload).toEqual(payload);
      expect(yield* count).toBe(1);

      yield* Deferred.succeed(reply, filed);
      expect(yield* Queue.take(outcomes)).toBe('DX-1');
      expect(yield* count).toBe(0);
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.effect('does not wait for the screenshot, but files the report with it', () =>
    Effect.gen(function* () {
      const { start, attempts } = yield* setup;
      const outbox = yield* start;
      let resolve: (blob: Blob) => void = () => {};
      const screenshot = new Promise<Blob>((done) => (resolve = done));
      yield* outbox.enqueue({ payload, screenshot });
      expect(yield* Queue.size(attempts)).toBe(0);

      resolve(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }));
      const { entry } = yield* Queue.take(attempts);
      expect(Array.from(entry.screenshot?.bytes ?? [])).toEqual([1, 2, 3]);
      expect(entry.screenshot?.type).toBe('image/jpeg');
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.effect('files without the screenshot when the capture fails', () =>
    Effect.gen(function* () {
      const { start, attempts } = yield* setup;
      const outbox = yield* start;
      yield* outbox.enqueue({ payload, screenshot: Promise.resolve(undefined) });
      expect((yield* Queue.take(attempts)).entry.screenshot).toBeUndefined();
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.effect('retries a failure after a delay and keeps finished uploads', () =>
    Effect.gen(function* () {
      const { start, attempts, outcomes, steps } = yield* setup;
      const outbox = yield* start;
      yield* outbox.enqueue({ payload });
      const first = yield* Queue.take(attempts);
      yield* first.save({ logKey: 'logs/1', logUrl: 'https://uploads.test/1', screenshotUrl: 'https://img.test/1' });
      yield* Deferred.fail(first.reply, new SupportSubmitError());

      // The clock only moves on adjustment, so advance until the drain has gone to sleep and been woken.
      const second = yield* Effect.race(
        Queue.take(attempts),
        TestClock.adjust('1 second').pipe(Effect.andThen(Effect.yieldNow), Effect.forever),
      );
      expect(second.entry).toMatchObject({
        attempts: 2,
        logKey: 'logs/1',
        logUrl: 'https://uploads.test/1',
        screenshotUrl: 'https://img.test/1',
      });
      yield* Deferred.succeed(second.reply, filed);
      expect(yield* Queue.take(outcomes)).toBe('DX-1');
      expect(yield* Queue.takeAll(steps)).toEqual(['started', 'delayed']);
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.effect('drops a report the service refuses', () =>
    Effect.gen(function* () {
      const { start, attempts, outcomes, count } = yield* setup;
      const outbox = yield* start;
      yield* outbox.enqueue({ payload });
      yield* Deferred.fail((yield* Queue.take(attempts)).reply, new SupportForbiddenError());
      expect(yield* Queue.take(outcomes)).toBe('refused');
      expect(yield* count).toBe(0);
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.effect('files a report left behind by an earlier session', () =>
    Effect.gen(function* () {
      const { start, attempts } = yield* setup;
      yield* OutboxStore.migrate();
      yield* OutboxStore.insert({ id: 'left', payload, now: 0, availableAt: 0 });
      yield* start;
      expect((yield* Queue.take(attempts)).entry.id).toBe('left');
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );
});

describe('OutboxStore', () => {
  it.effect('leases a claimed report until the lease runs out', () =>
    Effect.gen(function* () {
      yield* OutboxStore.migrate();
      yield* OutboxStore.insert({ id: 'a', payload, now: 0, availableAt: 0 });
      expect((yield* OutboxStore.claim({ now: 0, lease: 100 }))._tag).toBe('Some');
      expect((yield* OutboxStore.claim({ now: 50, lease: 100 }))._tag).toBe('None');
      // A late screenshot must not release a report that is being delivered.
      yield* OutboxStore.attachScreenshot('a', undefined, 50);
      expect((yield* OutboxStore.claim({ now: 60, lease: 100 }))._tag).toBe('None');
      expect(yield* OutboxStore.nextDue()).toBe(100);
      expect((yield* OutboxStore.claim({ now: 100, lease: 100 }))._tag).toBe('Some');
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('drops a report it cannot read rather than claiming it forever', () =>
    Effect.gen(function* () {
      yield* OutboxStore.migrate();
      const sql = yield* SqlClient.SqlClient;
      yield* sql`INSERT INTO support_report (id, created_at, payload, available_at) VALUES ('bad', 0, 'nope', 0)`;
      expect((yield* OutboxStore.claim({ now: 0, lease: 1 }))._tag).toBe('None');
      expect(yield* OutboxStore.nextDue()).toBeUndefined();
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('migrates a database that already holds the tables, once', () =>
    Effect.gen(function* () {
      yield* SqlMigrations.apply(init);
      yield* OutboxStore.insert({ id: 'kept', payload, now: 0, availableAt: 7 });
      yield* OutboxStore.migrate();
      yield* OutboxStore.migrate();
      expect(yield* OutboxStore.nextDue()).toBe(7);
      const sql = yield* SqlClient.SqlClient;
      const rows = yield* sql`SELECT * FROM support_report_migrations`;
      expect(rows).toHaveLength(Object.keys(MIGRATIONS).length);
    }).pipe(Effect.provide(TestLayer)),
  );

  it('lists every migration, and creates only what is missing', () => {
    const files = readdirSync(new URL('../migrations/report-outbox', import.meta.url)).filter((name) =>
      name.endsWith('.sql'),
    );
    expect(files.map((name) => name.replace('.sql', '')).sort()).toEqual(Object.keys(MIGRATIONS).sort());
    for (const statement of SqlMigrations.splitStatements(init)) {
      expect(statement).toMatch(/^CREATE (TABLE|INDEX) IF NOT EXISTS /);
    }
  });
});
