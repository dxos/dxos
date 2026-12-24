//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Migrator from 'effect/sql/Migrator';
import * as SqlClient from 'effect/sql/SqlClient';
import type * as SqlError from 'effect/sql/SqlError';

import * as SqlService from '@dxos/compute/SqlService';
import { log } from '@dxos/log';

import { MIGRATIONS, MIGRATIONS_TABLE } from '../migrations/report-outbox/index.ts';

/** Namespace owning the outbox's tables. */
const DATABASE = 'support-outbox';

/** What an issue is filed from, fixed when the user submits so a late delivery still describes that moment. */
export const Payload = Schema.Struct({
  title: Schema.String,
  body: Schema.String,
  severity: Schema.optional(Schema.Literals(['High priority', 'Medium priority', 'Low priority'])),
  labels: Schema.Array(Schema.String),
  version: Schema.optional(Schema.String),
  includeLogs: Schema.Boolean,
  did: Schema.String,
  session: Schema.optional(
    Schema.Struct({
      distinctId: Schema.String,
      widgetSessionId: Schema.String,
      sessionId: Schema.optional(Schema.String),
      replayUrl: Schema.optional(Schema.String),
      currentUrl: Schema.optional(Schema.String),
    }),
  ),
});
export interface Payload extends Schema.Schema.Type<typeof Payload> {}

const PayloadJson = Schema.fromJsonString(Payload);

export type Screenshot = { readonly bytes: Uint8Array; readonly type: string };

/** Where finished uploads went. */
export type Uploads = {
  readonly screenshotUrl?: string;
  readonly logKey?: string;
  readonly logUrl?: string;
};

export type Entry = Uploads & {
  readonly id: string;
  readonly createdAt: number;
  readonly payload: Payload;
  readonly screenshot?: Screenshot;
  /** Deliveries started, the current one included. */
  readonly attempts: number;
};

type Row = {
  readonly id: string;
  readonly created_at: number;
  readonly payload: string;
  readonly screenshot: Uint8Array | null;
  readonly screenshot_type: string | null;
  readonly screenshot_url: string | null;
  readonly log_key: string | null;
  readonly log_url: string | null;
  readonly attempts: number;
};

/** The outbox's own database over the host `SqlService`. */
export const layer: Layer.Layer<SqlClient.SqlClient, never, SqlService.SqlService> = SqlService.database({
  name: DATABASE,
});

export const migrate = (): Effect.Effect<void, SqlError.SqlError, SqlClient.SqlClient> =>
  Migrator.make({})({ loader: Migrator.fromRecord(MIGRATIONS), table: MIGRATIONS_TABLE }).pipe(
    // A malformed bundled manifest is a defect, not something a caller can recover from.
    Effect.catchTag('MigrationError', (error) => Effect.die(error)),
    Effect.asVoid,
  );

export const insert = Effect.fnUntraced(function* (entry: {
  id: string;
  payload: Payload;
  now: number;
  availableAt: number;
}) {
  const sql = yield* SqlClient.SqlClient;
  const payload = yield* Schema.encodeEffect(PayloadJson)(entry.payload).pipe(Effect.orDie);
  yield* sql`
    INSERT INTO support_report (id, created_at, payload, available_at)
    VALUES (${entry.id}, ${entry.now}, ${payload}, ${entry.availableAt})
  `;
});

/** Adds the screenshot, if there is one, and releases the report for delivery. */
export const attachScreenshot = Effect.fnUntraced(function* (
  id: string,
  screenshot: Screenshot | undefined,
  now: number,
) {
  const sql = yield* SqlClient.SqlClient;
  // A report already claimed holds a lease that must not be cut short, or a second delivery would file it twice.
  yield* sql`
    UPDATE support_report
    SET screenshot = ${screenshot?.bytes ?? null}, screenshot_type = ${screenshot?.type ?? null}, available_at = ${now}
    WHERE id = ${id} AND attempts = 0
  `;
});

/**
 * Takes the oldest due report and leases it for `lease` ms, so no other tab delivers it meanwhile; a delivery that
 * dies with its tab becomes due again when the lease runs out.
 */
export const claim = Effect.fnUntraced(function* ({ now, lease }: { now: number; lease: number }) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<Row>`
    UPDATE support_report SET attempts = attempts + 1, available_at = ${now + lease}
    WHERE id = (
      SELECT id FROM support_report WHERE available_at <= ${now} ORDER BY available_at, created_at LIMIT 1
    )
    RETURNING *
  `;
  if (!row) {
    return Option.none<Entry>();
  }
  const payload = yield* Schema.decodeUnknownEffect(PayloadJson)(row.payload).pipe(Effect.option);
  if (Option.isNone(payload)) {
    // Written by an incompatible build: it can never be filed, and would otherwise be claimed forever.
    log.error('dropped unreadable support report', { id: row.id });
    yield* sql`DELETE FROM support_report WHERE id = ${row.id}`;
    return Option.none<Entry>();
  }
  return Option.some<Entry>({
    id: row.id,
    createdAt: row.created_at,
    payload: payload.value,
    ...(row.screenshot ? { screenshot: { bytes: row.screenshot, type: row.screenshot_type ?? 'image/jpeg' } } : {}),
    ...(row.screenshot_url ? { screenshotUrl: row.screenshot_url } : {}),
    ...(row.log_key ? { logKey: row.log_key } : {}),
    ...(row.log_url ? { logUrl: row.log_url } : {}),
    attempts: row.attempts,
  });
});

/** Records finished uploads; the screenshot bytes are dropped once they are stored remotely. */
export const saveUploads = Effect.fnUntraced(function* (id: string, { screenshotUrl, logKey, logUrl }: Uploads) {
  const sql = yield* SqlClient.SqlClient;
  if (screenshotUrl) {
    yield* sql`UPDATE support_report SET screenshot_url = ${screenshotUrl}, screenshot = NULL WHERE id = ${id}`;
  }
  if (logKey) {
    yield* sql`UPDATE support_report SET log_key = ${logKey} WHERE id = ${id}`;
  }
  if (logUrl) {
    yield* sql`UPDATE support_report SET log_url = ${logUrl} WHERE id = ${id}`;
  }
});

export const retryAt = Effect.fnUntraced(function* (id: string, availableAt: number) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`UPDATE support_report SET available_at = ${availableAt} WHERE id = ${id}`;
});

export const remove = Effect.fnUntraced(function* (id: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`DELETE FROM support_report WHERE id = ${id}`;
});

/** When the next report falls due, or undefined when the outbox is empty. */
export const nextDue = Effect.fnUntraced(function* () {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{ due: number | null }>`SELECT MIN(available_at) AS due FROM support_report`;
  return row?.due ?? undefined;
});
