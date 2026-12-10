//
// Copyright 2026 DXOS.org
//

import { Repo } from '@automerge/automerge-repo';
import { type NativeSigner, SubductionBackend, type SubductionExtensions } from '@automerge/automerge-repo-subduction';
import { type Subduction } from '@automerge/subduction';
import * as Effect from 'effect/Effect';
import * as SqlClient from 'effect/sql/SqlClient';

import * as RuntimeProvider from '@dxos/effect/RuntimeProvider';
import { log } from '@dxos/log';

import { type SqliteStorageAdapter } from '../sqlite-storage-adapter.ts';
import { deleteRemoteHeads } from './0001_delete_remote_heads.ts';
import { selfCheckpointedFragments } from './0002_self_checkpointed_fragments.ts';
import { type ClassicalImportRepo, importClassicalDocuments } from './0003_import_classical_documents.ts';

/**
 * Data migrations over the Subduction records in `automerge_chunks` — rewrites that need the
 * engine or a sweep, unlike the schema DDL in `migrations/chunks`. Each lives in its own numbered
 * file and is recorded in `automerge_subduction_migrations` when it reports itself done; a later
 * open skips it. Order is the order here, and a migration that throws stops the run so the ones
 * after it still see the store they were written against.
 *
 * EVERY MIGRATION MUST BE IDEMPOTENT. Applying and recording are separate commits, and an open can
 * die between them, so a migration reruns against a database it already changed and must change
 * nothing the second time. The ledger is a performance optimization only — it saves the rerun's
 * sweep of every stored record on every open — never what makes a migration safe: a database must
 * be correct with the migration applied any number of times, with or without its ledger row.
 */
export const MIGRATIONS: readonly Migration[] = [
  deleteRemoteHeads,
  selfCheckpointedFragments,
  importClassicalDocuments,
];

export type MigrationEngine = {
  subduction: Subduction;
  /** The Repo over that engine, for migrations that write documents rather than records. */
  repo: ClassicalImportRepo;
};

/**
 * Runs `work` on an engine of its own over the store, flushed and closed once `work` resolves. Never the serving
 * engine: a loaded tree keeps the fragment it holds for a head, so a record rewritten under an engine that has read
 * the tree stays invisible to that engine until it loads the tree again.
 */
export type WithMigrationEngine = <A>(work: (engine: MigrationEngine) => Promise<A>) => Promise<A>;

export type MigrationContext = {
  storage: SqliteStorageAdapter;
  withEngine: WithMigrationEngine;
};

/** {@link WithMigrationEngine} over `storage`, signing what it writes with `signer`. */
export const migrationEngine =
  (storage: SqliteStorageAdapter, signer: NativeSigner): WithMigrationEngine =>
  async (work) => {
    const backend = new SubductionBackend({ signer, storage });
    const repo = new Repo<SubductionExtensions>({ backend });
    try {
      const result = await work({ subduction: backend.subduction, repo });
      // Rejects on a failed store, which `shutdown` would only log.
      await repo.flush();
      return result;
    } finally {
      await repo.shutdown();
    }
  };

export type Migration = {
  /** Ledger key: stable for the migration's lifetime, never reused. */
  name: string;
  /**
   * Resolves `true` once nothing is left to do, so the run is recorded; `false` runs it again next
   * open. Must be idempotent (see {@link MIGRATIONS}): it can run again after a crash, recorded or not.
   */
  run: (context: MigrationContext) => Promise<boolean>;
};

/**
 * Runs every migration in `migrations` that the ledger does not list yet. Errors propagate: the
 * caller decides what a failed migration means for the host.
 */
export const runMigrations = async (
  context: MigrationContext,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<void> => {
  const run = RuntimeProvider.runPromise(context.storage.runtime);
  for (const migration of migrations) {
    if (await run(hasMigration(migration.name))) {
      continue;
    }
    const startedAt = Date.now();
    const done = await migration.run(context);
    if (done) {
      await run(recordMigration(migration.name));
    }
    log.info('subduction migration ran', {
      migration: migration.name,
      recorded: done,
      durationMs: Date.now() - startedAt,
    });
  }
};

const hasMigration = (name: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{
      n: number;
    }>`SELECT count(*) AS n FROM automerge_subduction_migrations WHERE name = ${name}`;
    return rows[0].n > 0;
  });

const recordMigration = (name: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const appliedAt = Date.now();
    yield* sql`INSERT OR IGNORE INTO automerge_subduction_migrations (name, applied_at) VALUES (${name}, ${appliedAt})`;
  });
