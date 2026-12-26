//
// Copyright 2026 DXOS.org
//

import { readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';

export const DEFAULT_URL = 'https://qa-service.dxos.workers.dev';

export type Credentials = { url: string; token: string };

type Variables = Readonly<Record<string, string | undefined>>;

export type CredentialSources = {
  /** The address the user set, which holds for a token from anywhere. */
  url?: string;
  /** From VS Code's secret storage. */
  token?: string;
  /** What VS Code was started with. Its `DX_QA_URL` holds for a token from a file too, as in the command line. */
  environment: Variables;
  /** Files with `DX_QA_URL` and `DX_QA_TOKEN`, best first. */
  files: readonly Variables[];
};

/**
 * The first token there is, with the address beside it. A file's address is used only for its own token, so that a file in
 * a checkout cannot send a token it does not hold to an address of its own.
 */
export const resolveCredentials = ({ url, token, environment, files }: CredentialSources): Credentials | undefined => {
  if (token) {
    return { url: url || DEFAULT_URL, token };
  }
  const source = [environment, ...files].find(({ DX_QA_TOKEN }) => DX_QA_TOKEN);
  return source?.DX_QA_TOKEN
    ? { url: url || environment.DX_QA_URL || source.DX_QA_URL || DEFAULT_URL, token: source.DX_QA_TOKEN }
    : undefined;
};

const readText = (file: string): Promise<string | undefined> => readFile(file, 'utf8').catch(() => undefined);

/** The checkout that holds a path: the closest directory with a `.git`. */
export const findCheckout = async (directory: string): Promise<string | undefined> => {
  const found = await stat(path.join(directory, '.git')).then(
    () => true,
    () => false,
  );
  const parent = path.dirname(directory);
  return found ? directory : parent === directory ? undefined : findCheckout(parent);
};

/** The primary checkout of a worktree, read from its `.git` file, since running git would trust the checkout's config. */
const primaryCheckout = async (checkout: string): Promise<string | undefined> => {
  const gitDirectory = (await readText(path.join(checkout, '.git')))?.match(/^gitdir: (.+)$/m)?.[1];
  if (!gitDirectory) {
    return undefined;
  }
  const absolute = path.resolve(checkout, gitDirectory);
  const common = await readText(path.join(absolute, 'commondir'));
  return common && path.dirname(path.resolve(absolute, common.trim()));
};

/**
 * What `.secrets/qa.env` holds, of each checkout and then of its primary one, since a new worktree has no secrets; after
 * all of them, what `pnpm qa login` stored for every checkout.
 */
export const readSecrets = async (checkouts: readonly string[], home = homedir()): Promise<Variables[]> => {
  const roots = await Promise.all(
    checkouts.map(async (checkout) => [checkout, (await primaryCheckout(checkout)) ?? checkout]),
  );
  const files = await Promise.all(
    [
      ...[...new Set(roots.flat())].map((root) => path.join(root, '.secrets', 'qa.env')),
      path.join(home, '.config', 'dxos', 'qa.env'),
    ].map(readText),
  );
  return files.flatMap((text) => (text === undefined ? [] : [{ ...parseEnv(text) }]));
};
