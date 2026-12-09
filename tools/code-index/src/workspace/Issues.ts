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
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, rename } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as SqlMigrations from '@dxos/sql-sqlite/SqlMigrations';

import { clientLayer } from '../internal/sqlite.ts';

/**
 * Issues filed from the web UI's command menu: a note, a screenshot, and the UI's state at the
 * moment, numbered `C-1`, `C-2`, … — a small issue tracker an agent can read and close from the CLI.
 */

export class IssuesError extends Data.TaggedError('code-index/IssuesError')<{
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

export type Issue = {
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

/** An issue with its whole discussion: what a sync moves between stores. */
export type IssueRecord = {
  readonly issue: Issue;
  /** Oldest first. */
  readonly comments: readonly Comment[];
};

export type Submission = {
  readonly text: string;
  readonly state: string;
  readonly metadata: string;
  readonly screenshot?: { readonly bytes: Uint8Array; readonly type: string };
};

export interface Api {
  readonly submit: (submission: Submission) => Effect.Effect<Issue, IssuesError>;
  /** Newest first; closed ones only with `all`. */
  readonly list: (options?: { readonly all?: boolean }) => Effect.Effect<Issue[], IssuesError>;
  readonly get: (id: string) => Effect.Effect<Issue | undefined, IssuesError>;
  readonly screenshot: (id: string) => Effect.Effect<Uint8Array | undefined, IssuesError>;
  /** Moves an issue to `status`, with a note on what was done when closing; false when there is no such issue. */
  readonly setStatus: (id: string, status: Status, resolution?: string) => Effect.Effect<boolean, IssuesError>;
  /** Adds to an issue's discussion; false when there is no such issue. */
  readonly comment: (id: string, comment: Omit<Comment, 'created'>) => Effect.Effect<boolean, IssuesError>;
  /** An issue's discussion, oldest first. */
  readonly comments: (id: string) => Effect.Effect<Comment[], IssuesError>;
  /** Every issue with its discussion, by number. */
  readonly records: () => Effect.Effect<IssueRecord[], IssuesError>;
  /** Writes an issue under its own number, replacing its fields and discussion but never its screenshot. */
  readonly put: (record: IssueRecord) => Effect.Effect<void, IssuesError>;
}

const PREFIX = 'C-';

export const formatId = (number: number): string => `${PREFIX}${number}`;

/** `C-12`, `c-12` and `12` all name issue 12. */
export const parseId = (id: string): number | undefined => {
  const match = /^(?:c-)?(\d+)$/i.exec(id.trim());
  return match ? Number(match[1]) : undefined;
};

/** One tracker per user, whichever repository a server indexes; `CODE_INDEX_ISSUES` moves it. */
export const defaultDir = (): string => process.env.CODE_INDEX_ISSUES ?? join(homedir(), '.code-index');

const SQLITE_FILE = 'issues.sqlite';

/** The tracker's file before issues were called reports; with its WAL and shared-memory files, or the latest writes stay behind. */
const LEGACY_FILE = 'reports.sqlite';

/** Whether `dir` holds a tracker database, under its current name or the one it had before. */
export const exists = (dir: string = defaultDir()): boolean =>
  existsSync(join(dir, SQLITE_FILE)) || existsSync(join(dir, LEGACY_FILE));

const adoptReports = async (dir: string) => {
  if (existsSync(join(dir, SQLITE_FILE)) || !existsSync(join(dir, LEGACY_FILE))) {
    return;
  }
  for (const suffix of ['-wal', '-shm', '']) {
    if (existsSync(join(dir, `${LEGACY_FILE}${suffix}`))) {
      await rename(join(dir, `${LEGACY_FILE}${suffix}`), join(dir, `${SQLITE_FILE}${suffix}`));
    }
  }
};

const migration = (name: string) =>
  SqlMigrations.apply(readFileSync(fileURLToPath(new URL(`./migrations/issues/${name}.sql`, import.meta.url)), 'utf8'));

const MIGRATIONS = {
  // Keys are what the database records as applied, so they keep the names they shipped with.
  '0001_reports': migration('0001_reports'),
  '0002_comments': migration('0002_comments'),
  '0003_issues': migration('0003_issues'),
};

const fail = (message: string) => (cause: unknown) => new IssuesError({ message, cause });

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

const toIssue = (row: Row): Issue => ({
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
    sql<Row>`SELECT ${sql.literal(COLUMNS)} FROM issues WHERE number = ${number}`.pipe(
      Effect.map((rows) => rows.map(toIssue)[0]),
      Effect.mapError(fail('Failed to read issue')),
    );

  return {
    submit: ({ text, state, metadata, screenshot }) =>
      Effect.gen(function* () {
        const now = Date.now();
        const [{ number }] = yield* sql<{ number: number }>`
          INSERT INTO issues (created, updated, text, state, metadata, screenshot, screenshot_type)
          VALUES (${now}, ${now}, ${text}, ${state}, ${metadata}, ${screenshot?.bytes ?? null}, ${screenshot?.type ?? null})
          RETURNING number`.pipe(Effect.mapError(fail('Failed to file issue')));
        const issue = yield* byNumber(number);
        return issue ?? (yield* Effect.fail(new IssuesError({ message: `Issue ${formatId(number)} vanished` })));
      }),

    list: (options) =>
      (options?.all
        ? sql<Row>`SELECT ${sql.literal(COLUMNS)} FROM issues ORDER BY number DESC`
        : sql<Row>`SELECT ${sql.literal(COLUMNS)} FROM issues WHERE status != 'closed' ORDER BY number DESC`
      ).pipe(
        Effect.map((rows) => rows.map(toIssue)),
        Effect.mapError(fail('Failed to list issues')),
      ),

    get: (id) => {
      const number = parseId(id);
      return number === undefined ? Effect.succeed(undefined) : byNumber(number);
    },

    screenshot: (id) => {
      const number = parseId(id);
      return number === undefined
        ? Effect.succeed(undefined)
        : sql<{ screenshot: Uint8Array | null }>`SELECT screenshot FROM issues WHERE number = ${number}`.pipe(
            Effect.map((rows) => rows[0]?.screenshot ?? undefined),
            Effect.mapError(fail('Failed to read screenshot')),
          );
    },

    setStatus: (id, status, resolution) => {
      const number = parseId(id);
      return number === undefined
        ? Effect.succeed(false)
        : sql<{ number: number }>`
            UPDATE issues SET status = ${status}, resolution = COALESCE(${resolution ?? null}, resolution), updated = ${Date.now()}
            WHERE number = ${number} RETURNING number`.pipe(
            Effect.map((rows) => rows.length > 0),
            Effect.mapError(fail('Failed to update issue')),
          );
    },

    comment: (id, { author, text }) => {
      const number = parseId(id);
      return number === undefined
        ? Effect.succeed(false)
        : Effect.gen(function* () {
            const issue = yield* byNumber(number);
            if (!issue) {
              return false;
            }
            const now = Date.now();
            yield* sql`INSERT INTO comments (issue, created, author, text) VALUES (${number}, ${now}, ${author}, ${text})`;
            yield* sql`UPDATE issues SET updated = ${now} WHERE number = ${number}`;
            return true;
          }).pipe(Effect.mapError(fail('Failed to add comment')));
    },

    comments: (id) => {
      const number = parseId(id);
      return number === undefined
        ? Effect.succeed([])
        : sql<Comment>`SELECT created, author, text FROM comments WHERE issue = ${number} ORDER BY id`.pipe(
            Effect.map((rows) => rows.map((row) => ({ created: row.created, author: row.author, text: row.text }))),
            Effect.mapError(fail('Failed to read comments')),
          );
    },

    records: () =>
      Effect.gen(function* () {
        const rows = yield* sql<Row>`SELECT ${sql.literal(COLUMNS)} FROM issues ORDER BY number`;
        const discussion = yield* sql<Comment & { readonly issue: number }>`
          SELECT issue, created, author, text FROM comments ORDER BY issue, id`;
        return rows.map(toIssue).map((issue): IssueRecord => ({
          issue,
          comments: discussion
            .filter((entry) => entry.issue === issue.number)
            .map(({ created, author, text }) => ({ created, author, text })),
        }));
      }).pipe(Effect.mapError(fail('Failed to read issues'))),

    put: ({ issue, comments }) =>
      sql
        .withTransaction(
          Effect.gen(function* () {
            const { number, created, updated, status, text, state, metadata } = issue;
            const resolution = issue.resolution ?? null;
            // An explicit number keeps the id the other store gave the issue; AUTOINCREMENT then counts on from it.
            yield* sql`
              INSERT INTO issues (number, created, updated, status, text, state, metadata, resolution)
              VALUES (${number}, ${created}, ${updated}, ${status}, ${text}, ${state}, ${metadata}, ${resolution})
              ON CONFLICT (number) DO UPDATE SET
                created = excluded.created, updated = excluded.updated, status = excluded.status, text = excluded.text,
                state = excluded.state, metadata = excluded.metadata, resolution = excluded.resolution`;
            yield* sql`DELETE FROM comments WHERE issue = ${number}`;
            for (const entry of comments) {
              yield* sql`INSERT INTO comments (issue, created, author, text) VALUES (${number}, ${entry.created}, ${entry.author}, ${entry.text})`;
            }
          }),
        )
        .pipe(Effect.mapError(fail(`Failed to write issue ${issue.id}`))),
  } satisfies Api;
});

/** Opens the tracker in `dir` for the enclosing scope. */
export const open = (dir: string = defaultDir()): Effect.Effect<Api, IssuesError, Scope.Scope> =>
  Effect.gen(function* () {
    yield* Effect.tryPromise({
      try: async () => {
        await mkdir(dir, { recursive: true });
        await adoptReports(dir);
      },
      catch: fail(`Cannot create ${dir}`),
    });
    const context = yield* Layer.build(clientLayer(join(dir, SQLITE_FILE))).pipe(
      Effect.mapError(fail('Failed to open the issues database')),
    );
    return yield* Effect.provide(make, context);
  });
