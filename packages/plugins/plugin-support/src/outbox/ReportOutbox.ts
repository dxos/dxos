//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Clock from 'effect/Clock';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Queue from 'effect/Queue';
import * as Semaphore from 'effect/Semaphore';
import type * as SqlClient from 'effect/sql/SqlClient';

import { log } from '@dxos/log';

import { SupportForbiddenError, SupportSubmitError } from '../errors.ts';
import type * as SupportService from '../types/SupportService.ts';
import * as OutboxStore from './OutboxStore.ts';

/** How long a queued report waits for its screenshot before it is filed without one. */
const SCREENSHOT_WAIT = 30_000;

/** Longest one delivery may take. The lease outlasts it, so a report is never delivered twice at once. */
const DELIVERY_TIMEOUT = 5 * 60_000;
const LEASE = DELIVERY_TIMEOUT + 60_000;

const RETRY_BASE = 5_000;
const RETRY_MAX = 5 * 60_000;

/** Longest the drain sleeps, since another tab may queue a report and close before it is filed. */
const MAX_SLEEP = 5 * 60_000;

export type EnqueueOptions = {
  payload: OutboxStore.Payload;
  /** The capture may still be running; the report is stored first and the picture added when it settles. */
  screenshot?: Promise<Blob | undefined>;
};

export type ReportOutbox = {
  /** Resolves once the report is stored, before anything is sent. */
  enqueue: (options: EnqueueOptions) => Effect.Effect<void, SupportSubmitError>;
};

export type ReportOutboxOptions = {
  /** Provides the outbox's database; see {@link OutboxStore.layer}. */
  database: Layer.Layer<SqlClient.SqlClient, unknown>;
  /** Files one report. `save` records a finished upload so a retry skips it. */
  deliver: (
    entry: OutboxStore.Entry,
    save: (uploads: OutboxStore.Uploads) => Effect.Effect<void, SupportSubmitError>,
  ) => Effect.Effect<SupportService.SupportIssueResult, SupportSubmitError | SupportForbiddenError>;
  /** The first attempt to file a report begins; later ones are silent until one settles it. */
  onStarted: (entry: OutboxStore.Entry) => Effect.Effect<void>;
  /** The first attempt failed and the report stays queued. */
  onDelayed: (entry: OutboxStore.Entry) => Effect.Effect<void>;
  onFiled: (entry: OutboxStore.Entry, result: SupportService.SupportIssueResult) => Effect.Effect<void>;
  /** The service will never take this report (the identity is not an internal account), so it was dropped. */
  onRefused: (entry: OutboxStore.Entry) => Effect.Effect<void>;
};

const retryDelay = (attempts: number) => Math.min(RETRY_BASE * 2 ** (attempts - 1), RETRY_MAX);

/**
 * A durable queue of reports, and the fiber that files them. Reports survive a reload and being offline; failures
 * retry with backoff until the service takes or refuses the report.
 */
export const make = Effect.fnUntraced(function* ({
  database,
  deliver,
  onStarted,
  onDelayed,
  onFiled,
  onRefused,
}: ReportOutboxOptions) {
  const scope = yield* Effect.scope;
  // Sliding, since one pending wake-up is as good as many.
  const wake = yield* Queue.sliding<void>(1);
  // Migrations run before every access, and two at once would contend for the migration lock.
  const semaphore = yield* Semaphore.make(1);

  const store = <A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>): Effect.Effect<A, SupportSubmitError> =>
    OutboxStore.migrate().pipe(
      Effect.andThen(effect),
      Effect.provide(database),
      Effect.mapError((cause) => new SupportSubmitError({ message: 'The report outbox is unavailable', cause })),
      semaphore.withPermits(1),
    );

  const process = Effect.fnUntraced(function* (entry: OutboxStore.Entry) {
    if (entry.attempts === 1) {
      yield* onStarted(entry);
    }
    const result = yield* deliver(entry, (uploads) => store(OutboxStore.saveUploads(entry.id, uploads))).pipe(
      Effect.timeoutOrElse({
        duration: DELIVERY_TIMEOUT,
        orElse: () => Effect.fail(new SupportSubmitError({ message: 'Filing the report timed out' })),
      }),
      Effect.result,
    );
    if (result._tag === 'Success') {
      yield* store(OutboxStore.remove(entry.id));
      yield* onFiled(entry, result.success);
    } else if (SupportForbiddenError.is(result.failure)) {
      yield* store(OutboxStore.remove(entry.id));
      yield* onRefused(entry);
    } else {
      const delay = retryDelay(entry.attempts);
      log.warn('support report not filed, will retry', { id: entry.id, delay, error: result.failure });
      yield* store(OutboxStore.retryAt(entry.id, (yield* Clock.currentTimeMillis) + delay));
      if (entry.attempts === 1) {
        yield* onDelayed(entry);
      }
    }
  });

  /** Files every due report, then waits for the next to fall due or for a new one. */
  const drain = Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    const entry = yield* store(OutboxStore.claim({ now, lease: LEASE }));
    if (Option.isSome(entry)) {
      return yield* process(entry.value);
    }
    const due = yield* store(OutboxStore.nextDue());
    const sleep = Math.min(Math.max((due ?? Infinity) - now, 0), MAX_SLEEP);
    yield* Effect.race(Queue.take(wake), Effect.sleep(sleep));
  }).pipe(
    Effect.catchCause((cause) =>
      Effect.sync(() => log.warn('support report outbox failed', { cause })).pipe(
        Effect.andThen(Effect.sleep(RETRY_MAX)),
      ),
    ),
  );
  yield* drain.pipe(Effect.forever, Effect.forkIn(scope));

  const attach = Effect.fnUntraced(function* (id: string, capture: Promise<Blob | undefined>) {
    const screenshot = yield* Effect.tryPromise(async () => {
      const blob = await capture;
      return blob && { bytes: new Uint8Array(await blob.arrayBuffer()), type: blob.type };
    }).pipe(Effect.orElseSucceed(() => undefined));
    yield* store(OutboxStore.attachScreenshot(id, screenshot, yield* Clock.currentTimeMillis));
    yield* Queue.offer(wake, undefined);
  });

  const enqueue: ReportOutbox['enqueue'] = Effect.fnUntraced(function* ({ payload, screenshot }) {
    const id = crypto.randomUUID();
    const now = yield* Clock.currentTimeMillis;
    yield* store(OutboxStore.insert({ id, payload, now, availableAt: screenshot ? now + SCREENSHOT_WAIT : now }));
    if (screenshot) {
      yield* attach(id, screenshot).pipe(
        Effect.catchCause((cause) => Effect.sync(() => log.warn('screenshot not attached', { id, cause }))),
        Effect.forkIn(scope),
      );
    }
    yield* Queue.offer(wake, undefined);
  });

  return { enqueue } satisfies ReportOutbox;
});
