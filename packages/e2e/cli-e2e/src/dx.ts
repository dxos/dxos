//
// Copyright 2026 DXOS.org
//

import { execFile } from 'node:child_process';
import { join, resolve } from 'node:path';

const DX_BIN = resolve(import.meta.dirname, '../../../devtools/cli/bin/dx');

export type DxResult = { status: number; stdout: string; stderr: string };

export type DxOptions = {
  /** Value of `DX_HOST`. */
  host: string;
  /** Home directory for the CLI's own profile, so that a developer's is neither read nor written. */
  home: string;
};

/** Runs `dx` as a user would, and resolves with its result whether or not it succeeds. */
export const runDx = (args: string[], { host, home }: DxOptions): Promise<DxResult> =>
  new Promise((resolve) => {
    execFile(
      DX_BIN,
      args,
      {
        timeout: 60_000,
        env: {
          ...process.env,
          HOME: home,
          // The wrapper finds `bun` through proto, which looks for itself in the home directory.
          PROTO_HOME: process.env.PROTO_HOME ?? join(process.env.HOME ?? '', '.proto'),
          // Else proto announces itself on stdout when it detects an agent.
          PROTO_REPORTER: 'text',
          NO_COLOR: '1',
          DX_HOST: host,
        },
      },
      (error, stdout, stderr) => {
        const status = typeof error?.code === 'number' ? error.code : error ? -1 : 0;
        resolve({ status, stdout, stderr });
      },
    );
  });
