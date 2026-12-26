//
// Copyright 2026 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import * as QaService from '../QaService.ts';
import { DEFAULT_URL, storeCredentials } from './credentials.ts';

const ACCOUNT = 'braneframe.1password.com';
const REFERENCE = 'op://eng-dev/network.dxos.qa/API_KEY';

const readToken = (stdin: boolean): string =>
  (stdin
    ? readFileSync(0, 'utf8')
    : execFileSync('op', ['read', '--account', ACCOUNT, REFERENCE], {
        encoding: 'utf8',
        stdio: ['inherit', 'pipe', 'inherit'],
      })
  ).trim();

/**
 * Keeps the service's token for every later command: read once from 1Password, or from stdin, and stored only when the
 * service accepts it. Resolves to the exit code.
 */
export const login = async ({ url = DEFAULT_URL, stdin }: { url?: string; stdin: boolean }): Promise<number> => {
  let token: string;
  try {
    token = readToken(stdin);
  } catch {
    // The error of a failed `op` is not printed, since it can carry the output, which is the token.
    console.error(`qa: the token was not read from ${stdin ? 'stdin' : '1Password'}; nothing was stored.`);
    return 1;
  }
  if (!/^\S+$/.test(token)) {
    console.error('qa: the token is empty or has spaces in it; nothing was stored.');
    return 1;
  }
  const exit = await Effect.runPromiseExit(
    QaService.makeClient({ url, token }).listRuns({ limit: 1 }).pipe(Effect.mapError(QaService.describeFailure)),
  );
  if (Exit.isFailure(exit)) {
    console.error(`qa: the token was not accepted, and nothing was stored: ${Cause.squash(exit.cause)}`);
    return 1;
  }
  console.log(`qa: logged in to ${url}; the token is in ${storeCredentials({ url, token })}.`);
  return 0;
};
