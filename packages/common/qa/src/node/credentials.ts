//
// Copyright 2026 DXOS.org
//

import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';

// Only `node:*` is imported here, since a push runs where no package was built or installed.

export const DEFAULT_URL = 'https://qa-service.dxos.workers.dev';

export type Credentials = { url: string; token: string };

type Variables = Readonly<Record<string, string | undefined>>;

/** Where `qa login` keeps the token: one file for every checkout of this user. */
export const userFile = (home = homedir()): string => path.join(home, '.config', 'dxos', 'qa.env');

const readVariables = (file: string): Variables[] =>
  existsSync(file) ? [{ ...parseEnv(readFileSync(file, 'utf8')) }] : [];

/**
 * The first token there is: from the environment, the checkout, the primary checkout, then {@link userFile}. It goes to
 * the address in the environment or the one beside it, so a file in a checkout cannot send another place's token away.
 */
export const readCredentials = ({
  workspaceRoot,
  env,
  home,
}: {
  workspaceRoot: string;
  env: Variables;
  home?: string;
}): Credentials | undefined => {
  // A new worktree has no secrets of its own, so the primary checkout's are read too.
  const primary = path.dirname(
    execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      cwd: workspaceRoot,
      encoding: 'utf8',
    }).trim(),
  );
  const files = [workspaceRoot, primary].map((root) => path.join(root, '.secrets', 'qa.env'));
  const source = [env, ...[...files, userFile(home)].flatMap(readVariables)].find(({ DX_QA_TOKEN }) => DX_QA_TOKEN);
  return source?.DX_QA_TOKEN
    ? { url: env.DX_QA_URL || source.DX_QA_URL || DEFAULT_URL, token: source.DX_QA_TOKEN }
    : undefined;
};

/** Writes {@link userFile}, readable by this user only, and returns its path. */
export const storeCredentials = ({ url, token }: Credentials, home?: string): string => {
  const file = userFile(home);
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  // The mode of a write holds only for a new file.
  if (existsSync(file)) {
    chmodSync(file, 0o600);
  }
  writeFileSync(file, `DX_QA_URL=${url}\nDX_QA_TOKEN=${token}\n`, { mode: 0o600 });
  return file;
};
