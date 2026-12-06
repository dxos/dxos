//
// Copyright 2026 DXOS.org
//

import { subDays } from 'date-fns';
import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import { afterAll, beforeAll, describe, test } from 'vitest';

import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as Trace from '@dxos/compute/Trace';
import { Blob, Database, Feed, Filter, Obj, Order, Query, Ref, Scope, Tag } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Cursor } from '@dxos/link';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as MailSync from '@dxos/plugin-inbox/MailSync';
import * as SystemTags from '@dxos/plugin-inbox/SystemTags';
import { ambientSyncServices, seedMailboxBinding, seedSenderOrganizations } from '@dxos/plugin-inbox/testing/sync';
import { TagIndex } from '@dxos/schema';
import { Message, Person } from '@dxos/types';

import { type JmapDataset, JmapMailApi } from '#services';
import { JmapOperation } from '#types';

import { JMAP_DOMAIN, JMAP_MAIL_CONNECTOR_ID } from '../../../constants.ts';
import { generateJmapDataset } from '../../../testing/jmap-fixtures.ts';
import { jmapSyncTestServices, runJmapSync } from '../../../testing/sync-fixture.ts';
import { JMAP_ABSENT_KEYWORD_TAGS, JMAP_KEYWORD_TAGS, JMAP_ROLE_TAGS } from './system-tags.ts';

/** Reads all synced messages from a seeded mailbox's feed. */
const queryFeedMessages = (db: Database.Database, mailbox: Mailbox.Mailbox) =>
  db.query(Query.select(Filter.type(Message.Message)).from(Scope.feed(Feed.getFeedUri(mailbox.feed.target!)!))).run();

/** Feed insertion order (oldest-inserted first) as message `created` timestamps. */
const insertionOrderTimestamps = async (db: Database.Database, mailbox: Mailbox.Mailbox) => {
  const feed = mailbox.feed.target!;
  const messages = await db
    .query(
      Query.select(Filter.type(Message.Message))
        .from(Scope.feed(Feed.getFeedUri(feed)!))
        .orderBy(Order.natural('asc')),
    )
    .run();
  return messages.map((message) => Date.parse(message.created));
};

const maxKey = (dataset: JmapDataset) =>
  Math.max(...dataset.emails.map((email) => new Date(email.receivedAt).getTime()));
const minKey = (dataset: JmapDataset) =>
  Math.min(...dataset.emails.map((email) => new Date(email.receivedAt).getTime()));

/**
 * Wraps a mock {@link JmapMailApi} so `emailGet` dies after `n` calls — simulates a mid-run crash to
 * assert the committed prefix is durable and a following run resumes.
 */
const withFaultAfterEmails = (n: number, dataset: JmapDataset): Layer.Layer<JmapMailApi> =>
  Layer.effect(
    JmapMailApi,
    Effect.gen(function* () {
      const inner = yield* JmapMailApi;
      let count = 0;
      return JmapMailApi.of({
        ...inner,
        emailGet: (target, ids, properties) => {
          // The empty-ids call is the first-tick state-token capture, not a message fetch — don't count
          // it toward the injected fetch fault.
          if (ids.length === 0) {
            return inner.emailGet(target, ids, properties);
          }
          count += 1;
          return count > n ? Effect.die(new Error('injected fault')) : inner.emailGet(target, ids, properties);
        },
      });
    }),
  ).pipe(Layer.provide(JmapMailApi.mock(dataset)));

/** Wraps a mock {@link JmapMailApi} recording every `emailGet` id, so a test can assert which emails
 *  were downloaded (vs skipped as already-synced before fetch). */
const countingJmapApi = (dataset: JmapDataset): { layer: Layer.Layer<JmapMailApi>; fetched: string[] } => {
  const fetched: string[] = [];
  const layer = Layer.effect(
    JmapMailApi,
    Effect.gen(function* () {
      const inner = yield* JmapMailApi;
      return JmapMailApi.of({
        ...inner,
        emailGet: (target, ids, properties) => {
          fetched.push(...ids);
          return inner.emailGet(target, ids, properties);
        },
      });
    }),
  ).pipe(Layer.provide(JmapMailApi.mock(dataset)));
  return { layer, fetched };
};

// The JMAP sync driven end-to-end against a real ECHO db + a mock JMAP API — no live account. The whole
// pipeline (query, dedup, decode, map, extraction, commit, cursor advance) exercises against generated data.
describe('runJmapSync against a mock JMAP API', () => {
  let builder: EchoTestBuilder;

  beforeAll(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterAll(async () => {
    await builder.close();
  });

  const seed = (options?: { max?: string; min?: string; options?: Record<string, unknown> }) =>
    seedMailboxBinding(builder, { source: JMAP_DOMAIN, connectorId: JMAP_MAIL_CONNECTOR_ID, ...options });
  const jmapKeyIds = (message: Message.Message) =>
    Obj.getMeta(message)
      .keys.filter((key) => key.source === JMAP_DOMAIN)
      .map((key) => key.id);
  const syncedIdsOf = async (db: Database.Database, mailbox: Mailbox.Mailbox) =>
    (await queryFeedMessages(db, mailbox)).flatMap(jmapKeyIds);

  test('syncs generated emails into the feed with contacts, threads, tags, and cursor', async ({ expect }) => {
    // A window inside the 30-day horizon and away from its day boundaries, so the walk covers the whole
    // dataset regardless of local timezone.
    const end = subDays(new Date(), 3);
    const start = subDays(new Date(), 12);
    const dataset = generateJmapDataset({ count: 40, seed: 11, start, end });

    const { db, mailbox, connection, binding } = await seed();

    // Contact extraction is an allow-list, and these fixtures generate random senders — see
    // `seedSenderOrganizations`.
    await seedSenderOrganizations(db, dataset);

    const { result, feedMessages } = await EffectEx.runPromise(
      Effect.gen(function* () {
        const result = yield* runJmapSync({ connection: Ref.make(connection) });
        const feedMessages = yield* Effect.promise(() => queryFeedMessages(db, mailbox));
        return { result, feedMessages };
      }).pipe(Effect.provide(jmapSyncTestServices(db, dataset))),
    );

    // The window walk fetched some emails; every synced message is a distinct dataset email.
    const datasetIds = new Set(dataset.emails.map((email) => email.id));
    const syncedIds = await syncedIdsOf(db, mailbox);
    expect(syncedIds.length).toBeGreaterThan(0);
    expect(new Set(syncedIds).size).toBe(syncedIds.length);
    expect(syncedIds.every((id) => datasetIds.has(id))).toBe(true);

    // `newMessages` is consistent with what landed in the feed.
    expect(result.newMessages).toBe(feedMessages.length);

    // Contacts: one Person per distinct sender among the messages that actually synced.
    const senderEmails = new Set(feedMessages.map((message) => message.sender?.email).filter(Boolean));
    const people = await db.query(Filter.type(Person.Person)).run();
    expect(people.length).toBe(senderEmails.size);

    // Folder tags: well-known roles (inbox/sent) map onto shared canonical tags — dropped roles
    // (archive/drafts/trash/junk) produce none — and custom folders become provider-scoped tags.
    // Keyword canonical tags (starred) are materialized up front alongside the folder tags, as is
    // `important`, which sync applies to mail from a sender the space already has a Person for.
    const tags = await db.query(Filter.type(Tag.Tag)).run();
    const canonical = new Set([
      ...dataset.folders.flatMap((folder) => {
        const id = folder.role ? JMAP_ROLE_TAGS[folder.role] : undefined;
        return id ? [id] : [];
      }),
      ...Object.values(JMAP_KEYWORD_TAGS).flatMap((id) => (id ? [id] : [])),
      ...Object.values(JMAP_ABSENT_KEYWORD_TAGS).flatMap((id) => (id ? [id] : [])),
      'important' as const,
    ]);
    const customCount = dataset.folders.filter((folder) => !folder.role).length;
    expect(tags.length).toBe(canonical.size + customCount);

    // Cursor advanced to the last synced key; backfill completed within the run (small dataset).
    expect(binding.max).toBeDefined();
    expect(Number.parseInt(binding.max!, 10)).toBeGreaterThan(0);
    expect(binding.min).toBeDefined();

    // Re-running is a no-op: dedup + cursor prevent duplicate work.
    const rerun = await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection) }).pipe(Effect.provide(jmapSyncTestServices(db, dataset))),
    );
    expect(rerun.newMessages).toBe(0);
    const afterRerun = await queryFeedMessages(db, mailbox);
    expect(afterRerun.length).toBe(feedMessages.length);
    expect((await db.query(Filter.type(Person.Person)).run()).length).toBe(people.length);
  });

  test('a re-run does not re-download already-synced messages (id-level dedup before fetch)', async ({ expect }) => {
    // Pinned clock so the re-run's forward window lands on the same high-water boundary as the first sync.
    const now = new Date('2026-07-16T12:00:00.000Z');
    const dataset = generateJmapDataset({ count: 12, seed: 55, start: subDays(now, 6), end: subDays(now, 1) });
    const { db, mailbox, connection } = await seed({ options: { syncBackDays: 14 } });

    // Initial full sync.
    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection), now }).pipe(Effect.provide(jmapSyncTestServices(db, dataset))),
    );
    expect((await syncedIdsOf(db, mailbox)).length).toBe(dataset.emails.length);

    // Re-run with a counting API. The forward window still *queries* the boundary message's id
    // (inclusive `after: max`), but it is already committed, so `skipCommitted` drops it before
    // `emailGet` — nothing downloads.
    const { layer, fetched } = countingJmapApi(dataset);
    const rerun = await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection), now }).pipe(
        Effect.provide(Layer.mergeAll(layer, ambientSyncServices(db))),
      ),
    );
    expect(rerun.newMessages).toBe(0);
    expect(fetched).toEqual([]);
  });

  test('emits trace status updates with advancing progress during sync', async ({ expect }) => {
    const end = subDays(new Date(), 3);
    const start = subDays(new Date(), 12);
    const dataset = generateJmapDataset({ count: 20, seed: 17, start, end });

    const { db, mailbox, connection } = await seed();

    const statusUpdates: Trace.PayloadType<typeof Trace.StatusUpdate>[] = [];
    const traceLayer = Trace.testTraceService().pipe(
      Layer.provide(
        Layer.succeed(Trace.TraceSink, {
          write: (message) => {
            for (const event of Trace.flatten(message)) {
              if (Trace.isOfType(Trace.StatusUpdate, event)) {
                statusUpdates.push(event.data);
              }
            }
          },
        }),
      ),
    );

    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection) }).pipe(
        Effect.provide(jmapSyncTestServices(db, dataset, { traceLayer })),
      ),
    );

    const progressCurrents = statusUpdates
      .map((update) => update.progress?.current)
      .filter((current): current is number => current !== undefined);
    expect(progressCurrents.length).toBeGreaterThan(0);
    expect(Math.max(...progressCurrents)).toBeGreaterThan(0);
    expect(statusUpdates.some((update) => update.progress?.total !== undefined && update.progress.total > 0)).toBe(
      true,
    );
    expect(statusUpdates.every((update) => update.progress?.key === MailSync.createSyncProgressKey(mailbox))).toBe(
      true,
    );
    // Names the phase as well as the mailbox: two meters run over one mailbox (sync, then analyze),
    // so the bare name left the user unable to tell which was moving.
    expect(statusUpdates.some((update) => update.message === `Syncing ${mailbox.name}`)).toBe(true);
  });

  // One meter for the whole chain: each run's total sizes the window it has left (`calculateTotal`), not
  // just its own capped share, and its count is the messages it keeps.
  test('each run of a capped sync reports a total covering the rest of the backfill', async ({ expect }) => {
    const now = new Date();
    const dataset = generateJmapDataset({ count: 25, seed: 31, start: subDays(now, 5), end: subDays(now, 1) });
    const { db, connection } = await seed();

    const runOnce = async () => {
      const progress: { current?: number; total?: number }[] = [];
      const traceLayer = Trace.testTraceService().pipe(
        Layer.provide(
          Layer.succeed(Trace.TraceSink, {
            write: (message) => {
              for (const event of Trace.flatten(message)) {
                if (Trace.isOfType(Trace.StatusUpdate, event) && event.data.progress) {
                  progress.push(event.data.progress);
                }
              }
            },
          }),
        ),
      );
      const exit = await EffectEx.runPromise(
        Effect.exit(runJmapSync({ connection: Ref.make(connection), now, maxMessages: 10 })).pipe(
          Effect.provide(jmapSyncTestServices(db, dataset, { traceLayer })),
        ),
      );
      const totals = progress.flatMap((update) => (update.total === undefined ? [] : [update.total]));
      return { exit, total: Math.max(...totals), current: progress.at(-1)?.current };
    };

    const runs = [await runOnce()];
    while (Exit.isFailure(runs.at(-1)!.exit)) {
      runs.push(await runOnce());
    }
    expect(runs).toHaveLength(3);
    // The first run sizes the whole backfill; the later ones size what is left, plus the boundary
    // message the backward window re-includes.
    expect(runs.map((run) => run.current)).toEqual([10, 10, 5]);
    expect(runs[0].total).toBe(25);
    expect(runs[1].total).toBeGreaterThanOrEqual(15);
    expect(runs[2].total).toBeGreaterThanOrEqual(5);
  });

  test('initial backward, incremental forward, and widening syncBackDays reopens backfill', async ({ expect }) => {
    const now = new Date();
    // Three disjoint date bands (distinct ids via idPrefix), oldest → newest: older, mid, recent.
    const mid = generateJmapDataset({
      count: 10,
      seed: 1,
      start: subDays(now, 13),
      end: subDays(now, 8),
      idPrefix: 'mid',
    });
    const recent = generateJmapDataset({
      count: 8,
      seed: 2,
      start: subDays(now, 5),
      end: subDays(now, 2),
      idPrefix: 'new',
    });
    const older = generateJmapDataset({
      count: 6,
      seed: 3,
      start: subDays(now, 25),
      end: subDays(now, 20),
      idPrefix: 'old',
    });
    const union = (...datasets: (typeof mid)[]) => ({
      session: mid.session,
      folders: mid.folders,
      emails: datasets.flatMap((dataset) => dataset.emails),
    });

    const { db, mailbox, connection, binding } = await seed({ options: { syncBackDays: 14 } });

    // 1) Initial: no cursor → backward from today down to the 14-day horizon. Only `mid` is in range.
    const r1 = await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection) }).pipe(Effect.provide(jmapSyncTestServices(db, mid))),
    );
    expect(r1.newMessages).toBe(mid.emails.length);
    expect(Number.parseInt(binding.max!, 10)).toBe(maxKey(mid)); // max set to the newest synced.
    const lowAfterInitial = Number.parseInt(binding.min!, 10);
    expect(lowAfterInitial).toBeLessThan(minKey(mid)); // backfill completed: min clamped to the horizon.

    // 2) Incremental: forward from `max`. A newer band has arrived; only it syncs, `min` unchanged.
    const r2 = await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection) }).pipe(
        Effect.provide(jmapSyncTestServices(db, union(mid, recent))),
      ),
    );
    expect(r2.newMessages).toBe(recent.emails.length);
    expect(Number.parseInt(binding.max!, 10)).toBe(maxKey(recent));
    expect(Number.parseInt(binding.min!, 10)).toBe(lowAfterInitial);

    // 3) Widen syncBackDays to 30 — the horizon moves below `min`, reopening backward. `older` is in
    // range; `max` stays put (older keys don't exceed it).
    Obj.update(binding, (binding) => {
      if (binding.spec.kind === 'external') {
        binding.spec.options = { ...(binding.spec.options ?? {}), syncBackDays: 30 };
      }
    });
    const highBeforeWiden = binding.max;
    const r3 = await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection) }).pipe(
        Effect.provide(jmapSyncTestServices(db, union(mid, recent, older))),
      ),
    );
    expect(r3.newMessages).toBe(older.emails.length);
    expect(binding.max).toBe(highBeforeWiden);
    expect(Number.parseInt(binding.min!, 10)).toBeLessThan(minKey(older));

    // All three bands landed exactly once.
    const ids = await syncedIdsOf(db, mailbox);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(mid.emails.length + recent.emails.length + older.emails.length);
  });

  test('an interrupted initial sync commits durably and a following run resumes both halves', async ({ expect }) => {
    const now = new Date();
    const dataset = generateJmapDataset({ count: 20, seed: 23, start: subDays(now, 10), end: subDays(now, 2) });
    const { db, mailbox, connection, binding } = await seed({ options: { syncBackDays: 14 } });

    // Fault after the first commit page (COMMIT_PAGE_SIZE = 10) — simulates a crash partway through
    // the initial backward (newest-first) walk.
    const exit = await EffectEx.runPromise(
      Effect.exit(runJmapSync({ connection: Ref.make(connection) })).pipe(
        Effect.provide(Layer.provideMerge(ambientSyncServices(db), withFaultAfterEmails(10, dataset))),
      ),
    );
    expect(Exit.isFailure(exit)).toBe(true);

    // The committed page is durable and a contiguous newest suffix (backward walks newest-first); `min`
    // is the oldest committed key, `max` the newest — no completion (the run errored, not exhausted).
    const committedAfterFault = await syncedIdsOf(db, mailbox);
    expect(committedAfterFault).toHaveLength(10);
    const sortedDesc = [...dataset.emails].sort(
      (left, right) => new Date(right.receivedAt).getTime() - new Date(left.receivedAt).getTime(),
    );
    expect(new Set(committedAfterFault)).toEqual(new Set(sortedDesc.slice(0, 10).map((email) => email.id)));
    expect(Number.parseInt(binding.max!, 10)).toBe(maxKey(dataset));
    expect(Number.parseInt(binding.min!, 10)).toBe(new Date(sortedDesc[9].receivedAt).getTime());

    // Recovery: a healthy run resumes the backward half from `min`, nothing new forward — everything
    // lands exactly once.
    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection) }).pipe(Effect.provide(jmapSyncTestServices(db, dataset))),
    );
    const finalIds = await syncedIdsOf(db, mailbox);
    expect(new Set(finalIds).size).toBe(finalIds.length);
    expect(finalIds).toHaveLength(dataset.emails.length);
    expect(Number.parseInt(binding.min!, 10)).toBeLessThan(minKey(dataset));
  });

  test('a capped run requests Operation.runAgain(), and repeated runs sync the whole mailbox', async ({ expect }) => {
    const now = new Date();
    const dataset = generateJmapDataset({ count: 30, seed: 29, start: subDays(now, 5), end: subDays(now, 1) });
    const { db, mailbox, connection } = await seed();

    const runOnce = () =>
      EffectEx.runPromise(
        Effect.exit(runJmapSync({ connection: Ref.make(connection), maxMessages: 10 })).pipe(
          Effect.provide(jmapSyncTestServices(db, dataset)),
        ),
      );

    // What must hold every run: never a duplicate, never fewer messages than before, a `RunAgainError`
    // exit exactly while capped, and eventual completion with the whole mailbox landed exactly once.
    let previousCount = 0;
    let runs = 0;
    let exit: Exit.Exit<unknown, unknown>;
    do {
      exit = await runOnce();
      runs += 1;
      const ids = await syncedIdsOf(db, mailbox);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.length).toBeGreaterThanOrEqual(previousCount);
      previousCount = ids.length;
      if (Exit.isFailure(exit)) {
        expect(Process.RunAgainError.is(Cause.squash(exit.cause))).toBe(true);
      }
    } while (Exit.isFailure(exit) && runs < 10);

    expect(Exit.isSuccess(exit)).toBe(true);
    const finalIds = await syncedIdsOf(db, mailbox);
    expect(new Set(finalIds).size).toBe(finalIds.length);
    expect(finalIds).toHaveLength(dataset.emails.length);
  });

  test('a run out of time requests Operation.runAgain(), and repeated runs sync the whole mailbox', async ({
    expect,
  }) => {
    const now = new Date();
    const dataset = generateJmapDataset({ count: 5, seed: 31, start: subDays(now, 5), end: subDays(now, 1) });
    const { db, mailbox, connection } = await seed();

    // A zero budget is spent as soon as one message is taken, so every run stops after exactly one.
    const runOnce = () =>
      EffectEx.runPromise(
        Effect.exit(runJmapSync({ connection: Ref.make(connection), timeBudgetMs: 0 })).pipe(
          Effect.provide(jmapSyncTestServices(db, dataset)),
        ),
      );

    const first = await runOnce();
    expect(Exit.isFailure(first) && Process.RunAgainError.is(Cause.squash(first.cause))).toBe(true);
    expect(await syncedIdsOf(db, mailbox)).toHaveLength(1);

    let runs = 1;
    let exit: Exit.Exit<unknown, unknown> = first;
    while (Exit.isFailure(exit) && runs < 20) {
      expect(Process.RunAgainError.is(Cause.squash(exit.cause))).toBe(true);
      exit = await runOnce();
      runs += 1;
    }

    expect(Exit.isSuccess(exit)).toBe(true);
    const finalIds = await syncedIdsOf(db, mailbox);
    expect(new Set(finalIds).size).toBe(finalIds.length);
    expect(finalIds).toHaveLength(dataset.emails.length);
  });

  test(
    'the newest message is not re-committed across backfill runs once it ages out of the dedup seed — ' +
      'regression: the forward high-boundary re-fetch duplicated it every run',
    async ({ expect }) => {
      const now = new Date();
      const dataset = generateJmapDataset({ count: 30, seed: 31, start: subDays(now, 5), end: subDays(now, 1) });
      const { db, mailbox, connection } = await seed();

      // `dedupSeedTail` (5) < messages backfilled after the newest, so a newest-only seed would evict the
      // newest from the dedup set and the forward `after: max` re-fetch would re-commit it (prod: >500).
      const runOnce = () =>
        EffectEx.runPromise(
          Effect.exit(runJmapSync({ connection: Ref.make(connection), maxMessages: 10, dedupSeedTail: 5 })).pipe(
            Effect.provide(jmapSyncTestServices(db, dataset)),
          ),
        );

      let runs = 0;
      let exit: Exit.Exit<unknown, unknown>;
      do {
        exit = await runOnce();
        runs += 1;
        const ids = await syncedIdsOf(db, mailbox);
        // The invariant the bug violated: never a duplicate, on any run.
        expect(new Set(ids).size).toBe(ids.length);
      } while (Exit.isFailure(exit) && runs < 10);

      expect(Exit.isSuccess(exit)).toBe(true);
      const finalIds = await syncedIdsOf(db, mailbox);
      expect(new Set(finalIds).size).toBe(finalIds.length);
      expect(finalIds).toHaveLength(dataset.emails.length);
    },
  );

  test("backward keeps JMAP's newest-first order and forward reverses to oldest-first", async ({ expect }) => {
    // Small enough to land in one page (QUERY_PAGE_SIZE = 50), so feed insertion order directly
    // reflects the query order.
    const end = subDays(new Date(), 3);
    const dataset = generateJmapDataset({ count: 4, seed: 7, start: subDays(end, 2), end });

    // No cursor → backward (initial sync): newest-first.
    const backward = await seed();
    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(backward.connection) }).pipe(
        Effect.provide(jmapSyncTestServices(backward.db, dataset)),
      ),
    );
    const backwardOrder = await insertionOrderTimestamps(backward.db, backward.mailbox);
    expect(backwardOrder).toEqual([...backwardOrder].sort((left, right) => right - left));

    // Forward (incremental resume): seed a cursor just below the dataset with `syncBackDays` short enough
    // that the horizon sits above `min`, so only the forward window is active. Oldest-first, so a capped
    // run advances `max` gap-free instead of jumping to the newest key and stranding the middle.
    const forwardCursor = String(minKey(dataset) - 1);
    const forward = await seed({ max: forwardCursor, min: forwardCursor, options: { syncBackDays: 1 } });
    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(forward.connection) }).pipe(
        Effect.provide(jmapSyncTestServices(forward.db, dataset)),
      ),
    );
    const forwardOrder = await insertionOrderTimestamps(forward.db, forward.mailbox);
    expect(forwardOrder).toEqual([...forwardOrder].sort((left, right) => left - right));
  });

  test('attachments land as Blobs on the feed with resolvable attachment refs', async ({ expect }) => {
    const end = subDays(new Date(), 3);
    const base = generateJmapDataset({ count: 1, seed: 5, start: subDays(end, 1), end });
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const dataset = {
      session: { ...base.session, downloadUrl: 'https://jmap.test/download/{accountId}/{blobId}/{name}?type={type}' },
      folders: base.folders,
      emails: [{ ...base.emails[0], attachments: [{ blobId: 'blob-1', name: 'photo.png', type: 'image/png' }] }],
      blobs: { 'blob-1': bytes },
    };

    const { db, mailbox, connection } = await seed();
    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection) }).pipe(Effect.provide(jmapSyncTestServices(db, dataset))),
    );

    const feedMessages = await queryFeedMessages(db, mailbox);
    expect(feedMessages).toHaveLength(1);
    const [attachment] = feedMessages[0].attachments ?? [];
    if (!attachment) {
      throw new Error('expected an attachment');
    }
    expect(attachment.name).toBe('photo.png');

    const blobs = await db
      .query(Query.select(Filter.type(Blob.Blob)).from(Scope.feed(Feed.getFeedUri(mailbox.feed.target!)!)))
      .run();
    expect(blobs).toHaveLength(1);

    const loadedBlob = await attachment.ref.load();
    expect(loadedBlob.id).toEqual(blobs[0].id);
  });

  test('JmapSync is marked idempotent for durable-execution retry', ({ expect }) => {
    expect(Operation.isIdempotent(JmapOperation.JmapSync)).toBe(true);
  });

  //
  // Incremental (Email/changes) sync.
  //

  const tokenOf = (binding: Cursor.Cursor): string | undefined =>
    binding.spec.kind === 'external' ? binding.spec.token : undefined;

  test('the first tick captures the Email/get state token (before backfill)', async ({ expect }) => {
    const end = subDays(new Date(), 3);
    const start = subDays(new Date(), 12);
    const dataset = { ...generateJmapDataset({ count: 6, seed: 81, start, end }), state: 'state-0' };
    const { db, mailbox, connection, binding } = await seed();

    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection) }).pipe(Effect.provide(jmapSyncTestServices(db, dataset))),
    );

    // The state token is captured and the (window) backfill still ran normally.
    expect(tokenOf(binding)).toBe('state-0');
    expect((await syncedIdsOf(db, mailbox)).length).toBe(dataset.emails.length);
  });

  test('an incremental run syncs only the delta created messages and advances the token', async ({ expect }) => {
    const now = new Date('2026-07-16T12:00:00.000Z');
    const base = generateJmapDataset({ count: 5, seed: 82, start: subDays(now, 6), end: subDays(now, 2) });
    const { db, mailbox, connection, binding } = await seed({ options: { syncBackDays: 14 } });

    // First tick: window backfill + capture 'state-0'.
    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection), now }).pipe(
        Effect.provide(jmapSyncTestServices(db, { ...base, state: 'state-0' })),
      ),
    );
    expect(tokenOf(binding)).toBe('state-0');
    expect((await syncedIdsOf(db, mailbox)).length).toBe(base.emails.length);

    // A new message arrives; the change log advances state-0 → state-1 with it created.
    const arrival = generateJmapDataset({ count: 1, seed: 83, start: subDays(now, 1), end: now, idPrefix: 'new' })
      .emails[0];
    const run2 = {
      ...base,
      emails: [...base.emails, arrival],
      state: 'state-1',
      changeLog: [{ sinceState: 'state-0', newState: 'state-1', created: [arrival.id] }],
    };
    const r2 = await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection), now }).pipe(Effect.provide(jmapSyncTestServices(db, run2))),
    );

    // Only the delta's created message synced; the token advanced to the new state.
    expect(r2.newMessages).toBe(1);
    expect(tokenOf(binding)).toBe('state-1');
    const ids = await syncedIdsOf(db, mailbox);
    expect(ids).toContain(arrival.id);
    expect(ids.length).toBe(base.emails.length + 1);
  });

  test('a delta during a reopened backfill advances the token on capped runs and lands every message once', async ({
    expect,
  }) => {
    const now = new Date('2026-07-16T12:00:00.000Z');
    const base = generateJmapDataset({ count: 5, seed: 91, start: subDays(now, 6), end: subDays(now, 2) });
    const { db, mailbox, connection, binding } = await seed({ options: { syncBackDays: 14 } });
    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection), now }).pipe(
        Effect.provide(jmapSyncTestServices(db, { ...base, state: 'state-0' })),
      ),
    );
    expect(tokenOf(binding)).toBe('state-0');

    // Widening the window reopens the backfill below the old horizon while the delta carries an import
    // dated in that unwalked range, one inside the synced range, and a normal arrival.
    Obj.update(binding, (binding) => {
      if (binding.spec.kind === 'external') {
        binding.spec.options = { ...(binding.spec.options ?? {}), syncBackDays: 30 };
      }
    });
    const older = generateJmapDataset({
      count: 25,
      seed: 92,
      start: subDays(now, 28),
      end: subDays(now, 16),
      idPrefix: 'old',
    });
    const single = (seed: number, startDays: number, endDays: number, idPrefix: string) =>
      generateJmapDataset({ count: 1, seed, start: subDays(now, startDays), end: subDays(now, endDays), idPrefix })
        .emails[0];
    const importedOld = single(93, 20, 19, 'imported-old');
    const importedMid = single(94, 5, 3, 'imported-mid');
    const arrival = single(95, 1, 0, 'arrival');
    const dataset = {
      ...base,
      emails: [...base.emails, ...older.emails, importedOld, importedMid, arrival],
      state: 'state-1',
      changeLog: [
        { sinceState: 'state-0', newState: 'state-1', created: [importedOld.id, importedMid.id, arrival.id] },
      ],
    };

    let runs = 0;
    let exit: Exit.Exit<unknown, unknown>;
    do {
      exit = await EffectEx.runPromise(
        Effect.exit(runJmapSync({ connection: Ref.make(connection), maxMessages: 10, now })).pipe(
          Effect.provide(jmapSyncTestServices(db, dataset)),
        ),
      );
      runs += 1;
      // The first run is capped by the backfill, yet the delta it consumed is not read again.
      expect(tokenOf(binding)).toBe('state-1');
    } while (Exit.isFailure(exit) && runs < 10);

    expect(Exit.isSuccess(exit)).toBe(true);
    expect(runs).toBeGreaterThan(1);
    const ids = await syncedIdsOf(db, mailbox);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(base.emails.length + older.emails.length + 3);
  });

  test('marks mail from an already-known sender as important', async ({ expect }) => {
    const now = new Date('2026-07-16T12:00:00.000Z');
    const dataset = generateJmapDataset({ count: 3, seed: 91, start: subDays(now, 6), end: subDays(now, 2) });
    const { db, mailbox, connection } = await seed({ options: { syncBackDays: 14 } });

    // Sync itself creates no contacts, so the Person has to pre-exist — which is the whole condition:
    // mail is important because the space already knows who sent it.
    const knownSender = dataset.emails[0]?.from?.[0]?.email;
    expect(knownSender, 'fixture produced no sender').toBeDefined();
    db.add(Person.make({ fullName: 'Known Sender', emails: [{ value: knownSender! }] }));
    await db.flush({ indexes: true });

    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection), now }).pipe(Effect.provide(jmapSyncTestServices(db, dataset))),
    );

    const importantTag = (await db.query(Filter.type(Tag.Tag)).run()).find((tag) =>
      Obj.getMeta(tag).keys.some((key) => key.source === SystemTags.SYSTEM_TAG_SOURCE && key.id === 'important'),
    );
    expect(importantTag, 'sync did not materialize the important tag').toBeDefined();
    const importantUri = Obj.getURI(importantTag!).toString();
    const index = TagIndex.bind(
      await EffectEx.runPromise(Database.load(mailbox.tags).pipe(Effect.provide(Database.layer(db)))),
    );

    const messages = await queryFeedMessages(db, mailbox);
    const fromKnown = messages.filter((message) => message.sender?.email === knownSender);
    const fromOthers = messages.filter((message) => message.sender?.email !== knownSender);
    expect(fromKnown.length).toBeGreaterThan(0);
    for (const message of fromKnown) {
      expect(index.tags(message.id), 'known sender not marked important').toContain(importantUri);
    }
    // The negative half matters as much: an unknown sender must NOT be marked, or the folder is noise.
    for (const message of fromOthers) {
      expect(index.tags(message.id), 'unknown sender wrongly marked important').not.toContain(importantUri);
    }
  });

  test('a stale state token clears it, falls back to the window scan, and recaptures', async ({ expect }) => {
    const now = new Date('2026-07-16T12:00:00.000Z');
    const base = generateJmapDataset({ count: 5, seed: 84, start: subDays(now, 6), end: subDays(now, 2) });
    const { db, mailbox, connection, binding } = await seed({ options: { syncBackDays: 14 } });

    // A prior run left a token the server can no longer resolve (evicted past its retention window).
    Obj.update(binding, (binding) => {
      if (binding.spec.kind === 'external') {
        binding.spec.token = 'evicted';
      }
    });

    // No change-log chain from 'evicted' → the mock fails with `cannotCalculateChanges`.
    const dataset = { ...base, state: 'state-current', changeLog: [] };
    const result = await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection), now }).pipe(Effect.provide(jmapSyncTestServices(db, dataset))),
    );

    // Fell back to the full window scan and recaptured the fresh token.
    expect(result.newMessages).toBe(base.emails.length);
    expect(tokenOf(binding)).toBe('state-current');
    expect((await syncedIdsOf(db, mailbox)).length).toBe(base.emails.length);
  });

  test('a crash mid-incremental leaves the token unadvanced and recovers with no duplicate', async ({ expect }) => {
    const now = new Date('2026-07-16T12:00:00.000Z');
    const base = generateJmapDataset({ count: 5, seed: 85, start: subDays(now, 6), end: subDays(now, 2) });
    const { db, mailbox, connection, binding } = await seed({ options: { syncBackDays: 14 } });

    // First tick: backfill + capture 'state-0'.
    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection), now }).pipe(
        Effect.provide(jmapSyncTestServices(db, { ...base, state: 'state-0' })),
      ),
    );
    expect(tokenOf(binding)).toBe('state-0');

    // A large delta arrives; fault after the first commit page (10) lands.
    const arrivals = generateJmapDataset({
      count: 15,
      seed: 86,
      start: subDays(now, 1),
      end: now,
      idPrefix: 'new',
    }).emails;
    const run2Dataset = {
      ...base,
      emails: [...base.emails, ...arrivals],
      state: 'state-1',
      changeLog: [{ sinceState: 'state-0', newState: 'state-1', created: arrivals.map((email) => email.id) }],
    };
    const exit = await EffectEx.runPromise(
      Effect.exit(runJmapSync({ connection: Ref.make(connection), now })).pipe(
        Effect.provide(Layer.provideMerge(ambientSyncServices(db), withFaultAfterEmails(10, run2Dataset))),
      ),
    );
    expect(Exit.isFailure(exit)).toBe(true);
    // Token NOT advanced — a crash before the delta fully drained keeps it at 'state-0'.
    expect(tokenOf(binding)).toBe('state-0');

    // Recovery: the next run re-fetches the whole delta, dedups the committed prefix, finishes clean.
    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection), now }).pipe(
        Effect.provide(jmapSyncTestServices(db, run2Dataset)),
      ),
    );
    expect(tokenOf(binding)).toBe('state-1');
    const ids = await syncedIdsOf(db, mailbox);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(base.emails.length + arrivals.length);
  });

  test('an incremental mailbox move retags an existing message (remote-wins) with no new feed append', async ({
    expect,
  }) => {
    const now = new Date('2026-07-16T12:00:00.000Z');
    const base = generateJmapDataset({ count: 3, seed: 90, start: subDays(now, 6), end: subDays(now, 2) });
    const { db, mailbox, connection, binding } = await seed({ options: { syncBackDays: 14 } });
    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection), now }).pipe(
        Effect.provide(jmapSyncTestServices(db, { ...base, state: 'state-0' })),
      ),
    );
    const before = (await syncedIdsOf(db, mailbox)).length;
    const targetId = base.emails[0].id;

    // The target email was moved from Inbox to the 'Work' folder (mb-custom-1) on the server.
    const movedEmails = base.emails.map((email) =>
      email.id === targetId ? { ...email, mailboxIds: { 'mb-custom-1': true } } : email,
    );
    const run2 = {
      ...base,
      emails: movedEmails,
      state: 'state-1',
      changeLog: [{ sinceState: 'state-0', newState: 'state-1', updated: [targetId] }],
    };
    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection), now }).pipe(Effect.provide(jmapSyncTestServices(db, run2))),
    );

    // No new feed message and the token advanced.
    expect((await syncedIdsOf(db, mailbox)).length).toBe(before);
    expect(tokenOf(binding)).toBe('state-1');

    // Remote-wins: the message now carries the Work tag and no longer the Inbox tag.
    const tagIndex = await EffectEx.runPromise(Database.load(mailbox.tags).pipe(Effect.provide(Database.layer(db))));
    const feedMessages = await queryFeedMessages(db, mailbox);
    const target = feedMessages.find((message) => jmapKeyIds(message).includes(targetId))!;
    const tags = await db.query(Filter.type(Tag.Tag)).run();
    const uriFor = (folderId: string) =>
      Obj.getURI(tags.find((tag) => Obj.getMeta(tag).keys.some((key) => key.id === folderId))!).toString();
    // The inbox role maps onto the canonical tag, not a folder-keyed provider tag.
    const inboxUri = Obj.getURI(
      tags.find((tag) =>
        Obj.getMeta(tag).keys.some((key) => key.source === SystemTags.SYSTEM_TAG_SOURCE && key.id === 'inbox'),
      )!,
    ).toString();
    const localTags = TagIndex.bind(tagIndex).tags(target.id);
    expect(localTags).toContain(uriFor('mb-custom-1'));
    expect(localTags).not.toContain(inboxUri);
  });

  test('an incremental $flagged keyword add stars an existing message (canonical starred tag)', async ({ expect }) => {
    const now = new Date('2026-07-16T12:00:00.000Z');
    const base = generateJmapDataset({ count: 3, seed: 93, start: subDays(now, 6), end: subDays(now, 2) });
    const { db, mailbox, connection } = await seed({ options: { syncBackDays: 14 } });
    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection), now }).pipe(
        Effect.provide(jmapSyncTestServices(db, { ...base, state: 'state-0' })),
      ),
    );
    const targetId = base.emails[0].id;

    // The target email was flagged (starred) on the server.
    const flaggedEmails = base.emails.map((email) =>
      email.id === targetId ? { ...email, keywords: { $flagged: true } } : email,
    );
    const run2 = {
      ...base,
      emails: flaggedEmails,
      state: 'state-1',
      changeLog: [{ sinceState: 'state-0', newState: 'state-1', updated: [targetId] }],
    };
    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection), now }).pipe(Effect.provide(jmapSyncTestServices(db, run2))),
    );

    // The message gained the canonical starred tag — the same one the local star toggle resolves.
    const tagIndex = await EffectEx.runPromise(Database.load(mailbox.tags).pipe(Effect.provide(Database.layer(db))));
    const feedMessages = await queryFeedMessages(db, mailbox);
    const target = feedMessages.find((message) => jmapKeyIds(message).includes(targetId))!;
    const tags = await db.query(Filter.type(Tag.Tag)).run();
    const starredUri = Obj.getURI(
      tags.find((tag) =>
        Obj.getMeta(tag).keys.some((key) => key.source === SystemTags.SYSTEM_TAG_SOURCE && key.id === 'starred'),
      )!,
    ).toString();
    expect(TagIndex.bind(tagIndex).tags(target.id)).toContain(starredUri);
  });

  test('$seen is read state both ways: unseen mail arrives unread, a remote $seen and a local read clear it', async ({
    expect,
  }) => {
    const now = new Date('2026-07-16T12:00:00.000Z');
    const base = generateJmapDataset({ count: 3, seed: 95, start: subDays(now, 6), end: subDays(now, 2) });
    const [seenEmail, readLocally, readRemotely] = base.emails;
    const emails = base.emails.map((email) =>
      email.id === seenEmail.id ? { ...email, keywords: { $seen: true } } : email,
    );
    const { db, mailbox, connection } = await seed({ options: { syncBackDays: 14 } });
    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection), now }).pipe(
        Effect.provide(jmapSyncTestServices(db, { ...base, emails, state: 'state-0' })),
      ),
    );

    const tagIndex = await EffectEx.runPromise(Database.load(mailbox.tags).pipe(Effect.provide(Database.layer(db))));
    const feedMessages = await queryFeedMessages(db, mailbox);
    const messageFor = (emailId: string) => {
      const message = feedMessages.find((message) => jmapKeyIds(message).includes(emailId));
      expect(message).toBeDefined();
      return message as Message.Message;
    };
    const tags = await db.query(Filter.type(Tag.Tag)).run();
    const unreadTag = tags.find((tag) =>
      Obj.getMeta(tag).keys.some((key) => key.source === SystemTags.SYSTEM_TAG_SOURCE && key.id === 'unread'),
    );
    expect(unreadTag).toBeDefined();
    const unreadUri = Obj.getURI(unreadTag as Tag.Tag).toString();
    const isUnread = (emailId: string) => TagIndex.bind(tagIndex).tags(messageFor(emailId).id).includes(unreadUri);
    expect(isUnread(seenEmail.id)).toBe(false);
    expect(isUnread(readLocally.id)).toBe(true);
    expect(isUnread(readRemotely.id)).toBe(true);

    // One message is opened here; another is read in a different client, which the delta reports.
    await EffectEx.runPromise(
      SystemTags.removeTag(mailbox, [messageFor(readLocally.id)], 'unread').pipe(Effect.provide(Database.layer(db))),
    );
    const run2: JmapDataset = {
      ...base,
      emails: emails.map((email) => (email.id === readRemotely.id ? { ...email, keywords: { $seen: true } } : email)),
      state: 'state-1',
      changeLog: [{ sinceState: 'state-0', newState: 'state-1', updated: [readRemotely.id] }],
    };
    const pushed: Record<string, Record<string, unknown>>[] = [];
    const recordingApi = Layer.effect(
      JmapMailApi,
      Effect.gen(function* () {
        const inner = yield* JmapMailApi;
        return JmapMailApi.of({
          ...inner,
          emailSetUpdates: (target, updates) => {
            pushed.push(updates);
            return inner.emailSetUpdates(target, updates);
          },
        });
      }),
    ).pipe(Layer.provide(JmapMailApi.mock(run2)));
    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection), now }).pipe(
        Effect.provide(Layer.mergeAll(recordingApi, ambientSyncServices(db))),
      ),
    );

    expect(isUnread(readRemotely.id)).toBe(false);
    expect(pushed).toEqual([{ [readLocally.id]: { 'keywords/$seen': true } }]);
  });

  test('the time budget never cuts a delta short, so a spent budget still applies every reconcile in one run', async ({
    expect,
  }) => {
    const now = new Date('2026-07-16T12:00:00.000Z');
    const base = generateJmapDataset({ count: 3, seed: 94, start: subDays(now, 6), end: subDays(now, 2) });
    const { db, mailbox, connection, binding } = await seed({ options: { syncBackDays: 14 } });
    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection), now }).pipe(
        Effect.provide(jmapSyncTestServices(db, { ...base, state: 'state-0' })),
      ),
    );

    // Every message was flagged on the server: three reconciles in one delta.
    const run2 = {
      ...base,
      emails: base.emails.map((email) => ({ ...email, keywords: { $flagged: true } })),
      state: 'state-1',
      changeLog: [{ sinceState: 'state-0', newState: 'state-1', updated: base.emails.map((email) => email.id) }],
    };
    // A replayed delta has no position inside it, so cutting reconciles on time could starve its tail;
    // even with the budget spent at once, all three apply and the token advances in a single run.
    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection), now, timeBudgetMs: 0 }).pipe(
        Effect.provide(jmapSyncTestServices(db, run2)),
      ),
    );
    expect(tokenOf(binding)).toBe('state-1');

    const tagIndex = await EffectEx.runPromise(Database.load(mailbox.tags).pipe(Effect.provide(Database.layer(db))));
    const tags = await db.query(Filter.type(Tag.Tag)).run();
    const starredUri = Obj.getURI(
      tags.find((tag) =>
        Obj.getMeta(tag).keys.some((key) => key.source === SystemTags.SYSTEM_TAG_SOURCE && key.id === 'starred'),
      )!,
    ).toString();
    for (const message of await queryFeedMessages(db, mailbox)) {
      expect(TagIndex.bind(tagIndex).tags(message.id)).toContain(starredUri);
    }
  });

  test('a created delta larger than the per-run budget syncs across bounded runs (maxChanges)', async ({ expect }) => {
    const now = new Date('2026-07-16T12:00:00.000Z');
    const base = generateJmapDataset({ count: 3, seed: 94, start: subDays(now, 6), end: subDays(now, 2) });
    const { db, mailbox, connection, binding } = await seed({ options: { syncBackDays: 14 } });
    await EffectEx.runPromise(
      runJmapSync({ connection: Ref.make(connection), now }).pipe(
        Effect.provide(jmapSyncTestServices(db, { ...base, state: 'state-0' })),
      ),
    );
    expect(tokenOf(binding)).toBe('state-0');

    // Four new emails arrive across two change steps; with a budget of 3, `Email/changes` returns them in
    // bounded chunks (`hasMoreChanges` → runAgain), advancing the state token to each chunk's `newState`.
    const arrivals = generateJmapDataset({
      count: 4,
      seed: 95,
      start: subDays(now, 1),
      end: now,
      idPrefix: 'new',
    }).emails;
    const dataset = {
      ...base,
      emails: [...base.emails, ...arrivals],
      state: 'state-2',
      changeLog: [
        { sinceState: 'state-0', newState: 'state-1', created: [arrivals[0].id, arrivals[1].id] },
        { sinceState: 'state-1', newState: 'state-2', created: [arrivals[2].id, arrivals[3].id] },
      ],
    };

    let runs = 0;
    let exit: Exit.Exit<unknown, unknown>;
    do {
      exit = await EffectEx.runPromise(
        Effect.exit(runJmapSync({ connection: Ref.make(connection), maxMessages: 3, now })).pipe(
          Effect.provide(jmapSyncTestServices(db, dataset)),
        ),
      );
      runs += 1;
      if (Exit.isFailure(exit)) {
        expect(Process.RunAgainError.is(Cause.squash(exit.cause))).toBe(true);
      }
    } while (Exit.isFailure(exit) && runs < 10);

    expect(Exit.isSuccess(exit)).toBe(true);
    expect(runs).toBeGreaterThan(1);
    expect(tokenOf(binding)).toBe('state-2');
    const ids = await syncedIdsOf(db, mailbox);
    for (const arrival of arrivals) {
      expect(ids).toContain(arrival.id);
    }
    expect(ids.length).toBe(base.emails.length + 4);
  });
});
