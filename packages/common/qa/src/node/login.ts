//
// Copyright 2026 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { BaseError } from '@dxos/errors';

import * as QaService from '../QaService.ts';
import { DEFAULT_URL, storeCredentials } from './credentials.ts';

const ACCOUNT = 'braneframe.1password.com';
const REFERENCE = 'op://eng-dev/network.dxos.qa/API_KEY';
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];

class LoginError extends BaseError.extend('QaLoginError', 'The login failed.') {}

export type LoginOptions = { url?: string; stdin: boolean };

/** Whether a token can be sent to an address without others on the network reading it. */
const isPrivate = (address: string): boolean => {
  const url = URL.canParse(address) ? new URL(address) : undefined;
  return url?.protocol === 'https:' || (url?.protocol === 'http:' && LOOPBACK.includes(url.hostname));
};

const readToken = (stdin: boolean): string =>
  (stdin
    ? readFileSync(0, 'utf8')
    : execFileSync('op', ['read', '--account', ACCOUNT, REFERENCE], {
        encoding: 'utf8',
        stdio: ['inherit', 'pipe', 'inherit'],
      })
  ).trim();

const authenticate = Effect.fnUntraced(function* ({ url = DEFAULT_URL, stdin }: LoginOptions) {
  if (!isPrivate(url)) {
    return yield* Effect.fail(new LoginError({ message: 'the address has to be https, or on this machine' }));
  }
  const token = yield* Effect.try({
    try: () => readToken(stdin),
    // The cause is left out, since that of a failed `op` can carry the output, which is the token.
    catch: () => new LoginError({ message: `the token was not read from ${stdin ? 'stdin' : '1Password'}` }),
  });
  if (!/^\S+$/.test(token)) {
    return yield* Effect.fail(new LoginError({ message: 'the token is empty or has spaces in it' }));
  }
  yield* QaService.makeClient({ url, token })
    .listRuns({ limit: 1 })
    .pipe(Effect.mapError((failure) => new LoginError({ message: QaService.describeFailure(failure) })));
  const file = yield* Effect.try({
    try: () => storeCredentials({ url, token }),
    catch: () => new LoginError({ message: 'the file in ~/.config/dxos could not be written' }),
  });
  return { url, file };
});

/**
 * Keeps the service's token for every later command: read once from 1Password, or from stdin, and stored only when the
 * service accepts it. Resolves to the exit code.
 */
export const login = async (options: LoginOptions): Promise<number> => {
  const exit = await Effect.runPromiseExit(authenticate(options).pipe(Effect.mapError(({ message }) => message)));
  if (Exit.isSuccess(exit)) {
    console.log(`qa: logged in to ${exit.value.url}; the token is in ${exit.value.file}.`);
    return 0;
  }
  const reason = Cause.hasDies(exit.cause) ? Cause.pretty(exit.cause) : Cause.squash(exit.cause);
  console.error(`qa: nothing was stored: ${reason}`);
  return 1;
};
