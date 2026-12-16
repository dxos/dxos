//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientResponse from 'effect/http/HttpClientResponse';
import * as Layer from 'effect/Layer';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import { oauthFields, parseEnvFile, readGoogleOAuth, resolveAccessToken } from './credentials.ts';

/** An HTTP client that answers every request with `body` and records the form fields it was sent. */
const fakeTokenEndpoint = (status: number, body: unknown) => {
  const sent: Record<string, string>[] = [];
  const layer = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) =>
      Effect.sync(() => {
        if (request.body._tag === 'Uint8Array') {
          sent.push(Object.fromEntries(new URLSearchParams(new TextDecoder().decode(request.body.body))));
        }
        return HttpClientResponse.fromWeb(request, new Response(JSON.stringify(body), { status }));
      }),
    ),
  );
  return { layer, sent };
};

describe('parseEnvFile', () => {
  test('reads KEY=value lines, skipping comments and empty values', ({ expect }) => {
    expect(
      parseEnvFile(
        ['# Gmail', 'client_id=abc', 'export client_secret="def"', "refresh_token='ghi'", 'access_token='].join('\n'),
      ),
    ).toEqual({ client_id: 'abc', client_secret: 'def', refresh_token: 'ghi' });
  });
});

describe('oauthFields', () => {
  test('accepts lower-case and GOOGLE_-prefixed names', ({ expect }) => {
    expect(oauthFields({ GOOGLE_CLIENT_ID: 'a', client_secret: 'b', GMAIL_REFRESH_TOKEN: 'c', OTHER: 'd' })).toEqual({
      client_id: 'a',
      client_secret: 'b',
      refresh_token: 'c',
    });
  });
});

describe('readGoogleOAuth', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'bank-import-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test('prefers the environment, then gmail.env, then plugin-google files', ({ expect }) => {
    writeFileSync(join(dir, 'gmail.env'), 'client_id=from-env-file\nrefresh_token=refresh-from-env-file\n');
    writeFileSync(
      join(dir, 'client_secret_123.json'),
      JSON.stringify({ installed: { client_id: 'from-json', client_secret: 'secret-from-json' } }),
    );
    writeFileSync(join(dir, 'gmail.json'), JSON.stringify({ refresh_token: 'refresh-from-json' }));
    const oauth = readGoogleOAuth({ GOOGLE_REFRESH_TOKEN: 'refresh-from-shell', PATH: '/bin' }, dir);
    expect(oauth).toMatchObject({
      clientId: 'from-env-file',
      clientSecret: 'secret-from-json',
      refreshToken: 'refresh-from-shell',
      accessTokenFromEnv: false,
    });
    expect(oauth.sources).toHaveLength(3);
  });

  test('finds nothing in an empty directory', ({ expect }) => {
    expect(readGoogleOAuth({}, dir)).toMatchObject({ clientId: undefined, refreshToken: undefined, sources: [] });
  });
});

describe('resolveAccessToken', () => {
  const refreshable = { clientId: 'id', clientSecret: 'secret', refreshToken: 'refresh', sources: [] };

  test('uses an access token set in the environment without refreshing', async ({ expect }) => {
    const { layer, sent } = fakeTokenEndpoint(200, { access_token: 'minted' });
    const token = await EffectEx.runPromise(
      resolveAccessToken({ ...refreshable, accessToken: 'explicit', accessTokenFromEnv: true }).pipe(
        Effect.provide(layer),
      ),
    );
    expect(token).toBe('explicit');
    expect(sent).toHaveLength(0);
  });

  test('mints an access token from a refresh token', async ({ expect }) => {
    const { layer, sent } = fakeTokenEndpoint(200, { access_token: 'minted', expires_in: 3599 });
    const token = await EffectEx.runPromise(resolveAccessToken(refreshable).pipe(Effect.provide(layer)));
    expect(token).toBe('minted');
    expect(sent).toEqual([
      { client_id: 'id', client_secret: 'secret', refresh_token: 'refresh', grant_type: 'refresh_token' },
    ]);
  });

  test("fails with Google's reason when the refresh is refused", async ({ expect }) => {
    const { layer } = fakeTokenEndpoint(400, {
      error: 'invalid_grant',
      error_description: 'Token has been expired or revoked.',
    });
    const exit = await Effect.runPromiseExit(resolveAccessToken(refreshable).pipe(Effect.provide(layer)));
    expect(Exit.isFailure(exit)).toBe(true);
    expect(String(exit)).toContain('TokenRefreshFailed');
  });

  test('fails naming what is missing', async ({ expect }) => {
    const { layer } = fakeTokenEndpoint(200, {});
    const exit = await Effect.runPromiseExit(
      resolveAccessToken({ clientId: 'id', sources: [] }).pipe(Effect.provide(layer)),
    );
    expect(String(exit)).toContain('MissingGmailCredentials');
  });
});
