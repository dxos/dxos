//
// Copyright 2026 DXOS.org
//

import * as SqlMigrations from '@dxos/sql-sqlite/SqlMigrations';

import init from './0001_init.sql?raw';

/** Keyed `<id>_<name>`, as `Migrator.fromRecord` expects; ids only increase and applied files never change. */
export const MIGRATIONS = {
  '0001_init': SqlMigrations.apply(init),
};

/** Own history table, since several packages share one physical database. */
export const MIGRATIONS_TABLE = 'echo_orm_mount_id_migrations';
