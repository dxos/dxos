//
// Copyright 2026 DXOS.org
//

import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

/**
 * The Bun binary that runs the CLI: this process's own under Bun, else the first on `PATH` or in
 * `~/.bun/bin` (the test suite runs under Node). `undefined` means there is no Bun on this machine.
 */
export const interpreter = (): string | undefined => {
  if (typeof globalThis.Bun !== 'undefined') {
    return process.execPath;
  }
  const candidates = [
    ...(process.env.PATH ?? '')
      .split(delimiter)
      .filter(Boolean)
      .map((entry) => join(entry, 'bun')),
    join(homedir(), '.bun/bin/bun'),
  ];
  return candidates.find((candidate) => existsSync(candidate));
};
