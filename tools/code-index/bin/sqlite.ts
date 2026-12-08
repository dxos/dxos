//
// Copyright 2026 DXOS.org
//

import { Database } from 'bun:sqlite';
import { existsSync } from 'node:fs';

/** Homebrew's SQLite, on Apple Silicon and on Intel. */
const HOMEBREW_SQLITE = ['/opt/homebrew/opt/sqlite/lib/libsqlite3.dylib', '/usr/local/opt/sqlite/lib/libsqlite3.dylib'];

// Bun on macOS links the system SQLite (3.43), older than the 3.45 ECHO's index requires, and the
// library can only be swapped before the first database opens.
if (process.platform === 'darwin') {
  const library = process.env.CODE_INDEX_SQLITE ?? HOMEBREW_SQLITE.find((path) => existsSync(path));
  if (library) {
    Database.setCustomSQLite(library);
  } else {
    console.warn(
      'code-index: macOS SQLite is too old for the agent; run `brew install sqlite` or set CODE_INDEX_SQLITE.',
    );
  }
}
