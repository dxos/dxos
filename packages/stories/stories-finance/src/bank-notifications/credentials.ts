//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import * as HttpClientResponse from 'effect/http/HttpClientResponse';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { BaseError } from '@dxos/errors';

export class MissingGmailCredentials extends BaseError.extend(
  'MissingGmailCredentials',
  'No Gmail credentials: set GOOGLE_ACCESS_TOKEN, or put client_id, client_secret and refresh_token in .secrets/gmail.env',
) {}

export class TokenRefreshFailed extends BaseError.extend('TokenRefreshFailed', 'Google refused to refresh the token') {}

/** The OAuth values a Gmail read can be authorized with; any subset may be present. */
export type GoogleOAuth = {
  readonly accessToken?: string;
  /** Whether the access token was set explicitly in the environment, which makes it win over a refresh. */
  readonly accessTokenFromEnv?: boolean;
  readonly clientId?: string;
  readonly clientSecret?: string;
  readonly refreshToken?: string;
  /** Where each value came from, for the run's log; never the values themselves. */
  readonly sources: readonly string[];
};

const FIELDS = ['access_token', 'client_id', 'client_secret', 'refresh_token'] as const;
type Field = (typeof FIELDS)[number];
type Values = Partial<Record<Field, string>>;

/** Reads `KEY=value` lines (`export`, quotes and comments allowed) as a `.env` file writes them. */
export const parseEnvFile = (content: string): Record<string, string> =>
  Object.fromEntries(
    content.split(/\r?\n/).flatMap((line) => {
      const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
      if (!match || line.trim().startsWith('#')) {
        return [];
      }
      const value = match[2].replace(/^(["'])(.*)\1$/, '$2');
      return value.length > 0 ? [[match[1], value]] : [];
    }),
  );

/**
 * Picks the OAuth fields out of variables named either way the repo uses them: `client_id` as AGENTS.md's
 * `.secrets/gmail.env` example writes it, or `GOOGLE_CLIENT_ID` as the stories-brain auth script reads it.
 */
export const oauthFields = (variables: Record<string, string | undefined>): Values =>
  Object.fromEntries(
    Object.entries(variables).flatMap(([name, value]) => {
      const field = name.toLowerCase().replace(/^(?:google|gmail)_/, '');
      return value && FIELDS.some((candidate) => candidate === field) ? [[field, value]] : [];
    }),
  );

const ClientSecretFile = Schema.Struct({
  client_id: Schema.String,
  client_secret: Schema.String,
});
const ClientSecretExport = Schema.Struct({
  web: Schema.optional(ClientSecretFile),
  installed: Schema.optional(ClientSecretFile),
});
const TokenFile = Schema.Struct({ refresh_token: Schema.optional(Schema.String) });

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

/**
 * The plugin-google live-test layout: Google's `client_secret_*.json` export and a `gmail.json` holding the refresh
 * token, so one set of files serves both.
 */
const pluginGoogleFiles = (secretsDir: string): Values => {
  const clientFile = readdirSync(secretsDir).find(
    (name) => name.startsWith('client_secret_') && name.endsWith('.json'),
  );
  const exported = clientFile
    ? Schema.decodeUnknownOption(ClientSecretExport)(readJson(join(secretsDir, clientFile)))
    : Option.none();
  const client = Option.getOrUndefined(
    exported.pipe(Option.flatMap(({ web, installed }) => Option.fromNullishOr(web ?? installed))),
  );
  const tokenPath = join(secretsDir, 'gmail.json');
  const token = existsSync(tokenPath)
    ? Option.getOrUndefined(Schema.decodeUnknownOption(TokenFile)(readJson(tokenPath)))
    : undefined;
  return {
    ...(client ? { client_id: client.client_id, client_secret: client.client_secret } : {}),
    ...(token?.refresh_token ? { refresh_token: token.refresh_token } : {}),
  };
};

/** The repository's `.secrets/` directory: beside the `pnpm-workspace.yaml` found walking up from `start`. */
export const findSecretsDir = (start: string): string | undefined => {
  let dir = start;
  for (let depth = 0; depth < 12; depth++) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) {
      return join(dir, '.secrets');
    }
    dir = join(dir, '..');
  }
  return undefined;
};

/**
 * Gathers Gmail OAuth values from, in order of precedence, the environment, `.secrets/gmail.env`, and plugin-google's
 * `.secrets/client_secret_*.json` with `.secrets/gmail.json`.
 */
export const readGoogleOAuth = (env: Record<string, string | undefined>, secretsDir?: string): GoogleOAuth => {
  const layers: { readonly source: string; readonly values: Values }[] = [];
  const fromEnv = oauthFields(
    Object.fromEntries(Object.entries(env).filter(([name]) => /^(?:GOOGLE|GMAIL)_/.test(name))),
  );
  layers.push({ source: 'environment', values: fromEnv });
  if (secretsDir && existsSync(secretsDir)) {
    const envFile = join(secretsDir, 'gmail.env');
    if (existsSync(envFile)) {
      layers.push({ source: envFile, values: oauthFields(parseEnvFile(readFileSync(envFile, 'utf8'))) });
    }
    layers.push({ source: `${secretsDir} (plugin-google files)`, values: pluginGoogleFiles(secretsDir) });
  }
  const pick = (field: Field) => layers.find(({ values }) => values[field])?.values[field];
  return {
    accessToken: pick('access_token'),
    accessTokenFromEnv: fromEnv.access_token !== undefined,
    clientId: pick('client_id'),
    clientSecret: pick('client_secret'),
    refreshToken: pick('refresh_token'),
    sources: layers.filter(({ values }) => Object.keys(values).length > 0).map(({ source }) => source),
  };
};

const TOKEN_URL = 'https://oauth2.googleapis.com/token';

const TokenResponse = Schema.Struct({
  access_token: Schema.optional(Schema.String),
  error: Schema.optional(Schema.String),
  error_description: Schema.optional(Schema.String),
});

/** Exchanges a refresh token for an access token at Google's token endpoint. */
export const refreshAccessToken = ({
  clientId,
  clientSecret,
  refreshToken,
}: {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly refreshToken: string;
}): Effect.Effect<string, TokenRefreshFailed, HttpClient.HttpClient> =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    const body = yield* HttpClientRequest.post(TOKEN_URL).pipe(
      HttpClientRequest.bodyUrlParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
      client.execute,
      Effect.flatMap(HttpClientResponse.schemaBodyJson(TokenResponse)),
      Effect.mapError(TokenRefreshFailed.wrap()),
    );
    if (!body.access_token) {
      return yield* Effect.fail(
        new TokenRefreshFailed({ context: { error: body.error, description: body.error_description } }),
      );
    }
    return body.access_token;
  });

/**
 * The access token to read Gmail with: one set explicitly in the environment, else one minted from a refresh token,
 * else a stored access token.
 */
export const resolveAccessToken = (
  oauth: GoogleOAuth,
): Effect.Effect<string, MissingGmailCredentials | TokenRefreshFailed, HttpClient.HttpClient> => {
  const { accessToken, accessTokenFromEnv, clientId, clientSecret, refreshToken } = oauth;
  if (accessToken && accessTokenFromEnv) {
    return Effect.succeed(accessToken);
  }
  if (clientId && clientSecret && refreshToken) {
    return refreshAccessToken({ clientId, clientSecret, refreshToken });
  }
  if (accessToken) {
    return Effect.succeed(accessToken);
  }
  return Effect.fail(
    new MissingGmailCredentials({
      context: {
        missing: [
          clientId ? undefined : 'client_id',
          clientSecret ? undefined : 'client_secret',
          refreshToken ? undefined : 'refresh_token',
        ].filter((field) => field !== undefined),
      },
    }),
  );
};
