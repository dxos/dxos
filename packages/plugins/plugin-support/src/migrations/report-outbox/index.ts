//
// Copyright 2026 DXOS.org
//

import { SqlMigrations } from '@dxos/sql-sqlite';

import init from './0001_init.sql?raw';

/**
 * Migrations keyed `<id>_<name>` as `Migrator.fromRecord` expects.
 * Ids must only ever increase, and an applied migration must never be edited.
 */
export const MIGRATIONS = {
  '0001_init': SqlMigrations.apply(init),
};

/** Own history table, since the outbox shares its physical database with other stores. */
export const MIGRATIONS_TABLE = 'support_report_migrations';
