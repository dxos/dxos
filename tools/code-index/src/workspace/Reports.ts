//
// Copyright 2026 DXOS.org
//
// @import-as-namespace
//

import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import type * as Scope from 'effect/Scope';
import * as Migrator from 'effect/sql/Migrator';
import * as SqlClient from 'effect/sql/SqlClient';
import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as SqlMigrations from '@dxos/sql-sqlite/SqlMigrations';

import { clientLayer } from '../internal/sqlite.ts';

/**
 * Reports filed from the web UI's command menu: a note, a screenshot, and the UI's state at the
 * moment, numbered `C-1`, `C-2`, … — a small issue tracker an agent can read and close from the CLI.
 */

export class ReportsError extends Data.TaggedError('code-index/ReportsError')<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

/** `blocked` waits on a decision rather than on a fix. */
export type Status = 'open' | 'blocked' | 'closed';

export const STATUSES: readonly Status[] = ['open', 'blocked', 'closed'];

const isStatus = (value: string): value is Status => STATUSES.some((status) => status === value);

export type Comment = {
  readonly created: number;
  readonly author: string;
  readonly text: string;
};

export type Report = {
  /** `C-<number>`. */
  readonly id: string;
  readonly number: number;
  readonly created: number;
  readonly updated: number;
  readonly status: Status;
  readonly text: string;
  /** JSON, as the UI described itself. */
  readonly state: string;
  /** JSON, where it was filed from. */
  readonly metadata: string;
  readonly screenshotType?: string;
  readonly resolution?: string;
};

export type Submission = {
  readonly text: string;
  readonly state: string;
  readonly metadata: string;
  readonly screenshot?: { readonly bytes: Uint8Array; readonly type: string };
};

export interface Api {
  readonly submit: (submission: Submission) => Effect.Effect<Report, ReportsError>;
  /** Newest first; closed ones only with `all`. */
  readonly list: (options?: { readonly all?: boolean }) => Effect.Effect<Report[], ReportsError>;
  readonly get: (id: string) => Effect.Effect<Report | undefined, ReportsError>;
  readonly screenshot: (id: string) => Effect.Effect<Uint8Array | undefined, ReportsError>;
  /** Moves a report to `status`, with a note on what was done when closing; false when there is no such report. */
  readonly setStatus: (id: string, status: Status, resolution?: string) => Effect.Effect<boolean, ReportsError>;
  /** Adds to a report's discussion; false when there is no such report. */
  readonly comment: (id: string, comment: Omit<Comment, 'created'>) => Effect.Effect<boolean, ReportsError>;
  /** A report's discussion, oldest first. */
  readonly comments: (id: string) => Effect.Effect<Comment[], ReportsError>;
}

const PREFIX = 'C-';

export const formatId = (number: number): string => `${PREFIX}${number}`;

/** `C-12`, `c-12` and `12` all name report 12. */
export const parseId = (id: string): number | undefined => {
  const match = /^(?:c-)?(\d+)$/i.exec(id.trim());
  return match ? Number(match[1]) : undefined;
};

/** One tracker per user, whichever repository a server indexes; `CODE_INDEX_REPORTS` moves it. */
export const defaultDir = (): string => process.env.CODE_INDEX_REPORTS ?? join(homedir(), '.code-index');

const SQLITE_FILE = 'reports.sqlite';

const MIGRATIONS = {
  '0001_reports': SqlMigrations.apply(
    readFileSync(fileURLToPath(new URL('./migrations/reports/0001_reports.sql', import.meta.url)), 'utf8'),
  ),
  '0002_comments': SqlMigrations.apply(
    readFileSync(fileURLToPath(new URL('./migrations/reports/0002_comments.sql', import.meta.url)), 'utf8'),
  ),
};

const fail = (message: string) => (cause: unknown) => new ReportsError({ message, cause });

type Row = {
  readonly number: number;
  readonly created: number;
  readonly updated: number;
  readonly status: string;
  readonly text: string;
  readonly state: string;
  readonly metadata: string;
  readonly screenshot_type: string | null;
  readonly resolution: string | null;
};

const toReport = (row: Row): Report => ({
  id: formatId(row.number),
  number: row.number,
  created: row.created,
  updated: row.updated,
  status: isStatus(row.status) ? row.status : 'open',
  text: row.text,
  state: row.state,
  metadata: row.metadata,
  screenshotType: row.screenshot_type ?? undefined,
  resolution: row.resolution ?? undefined,
});

const COLUMNS = 'number, created, updated, status, text, state, metadata, screenshot_type, resolution';

const make: Effect.Effect<Api, never, SqlClient.SqlClient> = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* Migrator.make({})({
    loader: Migrator.fromRecord(MIGRATIONS),
    table: 'code_index_reports_migrations',
  }).pipe(Effect.orDie);

  const byNumber = (number: number) =>
    sql<Row>`SELECT ${sql.literal(COLUMNS)} FROM reports WHERE number = ${number}`.pipe(
      Effect.map((rows) => rows.map(toReport)[0]),
      Effect.mapError(fail('Failed to read report')),
    );

  return {
    submit: ({ text, state, metadata, screenshot }) =>
      Effect.gen(function* () {
        const now = Date.now();
        const [{ number }] = yield* sql<{ number: number }>`
          INSERT INTO reports (created, updated, text, state, metadata, screenshot, screenshot_type)
          VALUES (${now}, ${now}, ${text}, ${state}, ${metadata}, ${screenshot?.bytes ?? null}, ${screenshot?.type ?? null})
          RETURNING number`.pipe(Effect.mapError(fail('Failed to file report')));
        const report = yield* byNumber(number);
        return report ?? (yield* Effect.fail(new ReportsError({ message: `Report ${formatId(number)} vanished` })));
      }),

    list: (options) =>
      (options?.all
        ? sql<Row>`SELECT ${sql.literal(COLUMNS)} FROM reports ORDER BY number DESC`
        : sql<Row>`SELECT ${sql.literal(COLUMNS)} FROM reports WHERE status != 'closed' ORDER BY number DESC`
      ).pipe(
        Effect.map((rows) => rows.map(toReport)),
        Effect.mapError(fail('Failed to list reports')),
      ),

    get: (id) => {
      const number = parseId(id);
      return number === undefined ? Effect.succeed(undefined) : byNumber(number);
    },

    screenshot: (id) => {
      const number = parseId(id);
      return number === undefined
        ? Effect.succeed(undefined)
        : sql<{ screenshot: Uint8Array | null }>`SELECT screenshot FROM reports WHERE number = ${number}`.pipe(
            Effect.map((rows) => rows[0]?.screenshot ?? undefined),
            Effect.mapError(fail('Failed to read screenshot')),
          );
    },

    setStatus: (id, status, resolution) => {
      const number = parseId(id);
      return number === undefined
        ? Effect.succeed(false)
        : sql<{ number: number }>`
            UPDATE reports SET status = ${status}, resolution = COALESCE(${resolution ?? null}, resolution), updated = ${Date.now()}
            WHERE number = ${number} RETURNING number`.pipe(
            Effect.map((rows) => rows.length > 0),
            Effect.mapError(fail('Failed to update report')),
          );
    },

    comment: (id, { author, text }) => {
      const number = parseId(id);
      return number === undefined
        ? Effect.succeed(false)
        : Effect.gen(function* () {
            const report = yield* byNumber(number);
            if (!report) {
              return false;
            }
            const now = Date.now();
            yield* sql`INSERT INTO comments (report, created, author, text) VALUES (${number}, ${now}, ${author}, ${text})`;
            yield* sql`UPDATE reports SET updated = ${now} WHERE number = ${number}`;
            return true;
          }).pipe(Effect.mapError(fail('Failed to add comment')));
    },

    comments: (id) => {
      const number = parseId(id);
      return number === undefined
        ? Effect.succeed([])
        : sql<Comment>`SELECT created, author, text FROM comments WHERE report = ${number} ORDER BY id`.pipe(
            Effect.map((rows) => rows.map((row) => ({ created: row.created, author: row.author, text: row.text }))),
            Effect.mapError(fail('Failed to read comments')),
          );
    },
  } satisfies Api;
});

/** Opens the tracker in `dir` for the enclosing scope. */
export const open = (dir: string = defaultDir()): Effect.Effect<Api, ReportsError, Scope.Scope> =>
  Effect.gen(function* () {
    yield* Effect.tryPromise({
      try: () => mkdir(dir, { recursive: true }),
      catch: fail(`Cannot create ${dir}`),
    });
    const context = yield* Layer.build(clientLayer(join(dir, SQLITE_FILE))).pipe(
      Effect.mapError(fail('Failed to open the reports database')),
    );
    return yield* Effect.provide(make, context);
  });
