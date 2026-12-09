//
// Copyright 2026 DXOS.org
//

// The package carries no Bun typings; this is the one `bun:sqlite` member the CLI entry calls.
declare module 'bun:sqlite' {
  export class Database {
    /** Loads SQLite from `path` in place of the bundled library; only before the first database opens. */
    static setCustomSQLite(path: string): boolean;
  }
}
