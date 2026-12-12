//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import { Database, type Ref } from '@dxos/echo';
import { type AccessToken, Connection } from '@dxos/link';
import { log } from '@dxos/log';

/**
 * Credentials needed to talk to a JMAP server: the server `host` (used to discover the session at
 * `https://${host}/.well-known/jmap`), the optional `account` (email/username for display and
 * identity matching), the Bearer `token`, and an optional `appPassword` used only for CalDAV (Basic
 * auth), which does not accept the JMAP token.
 */
export type Credentials = {
  readonly host: string;
  readonly account: string | undefined;
  readonly token: string;
  readonly appPassword?: string;
};

/** Separates the Bearer token from the CalDAV app password in the stored `AccessToken.token`. */
const SECRET_SEPARATOR = '\n';

/**
 * Encodes the secrets a JMAP connection stores in its single `AccessToken.token`. Without an app
 * password the token is stored unchanged, so connections made before the field existed still decode.
 */
export const encodeSecret = ({ token, appPassword }: { token: string; appPassword?: string }): string =>
  appPassword && appPassword.length > 0 ? `${token}${SECRET_SEPARATOR}${appPassword}` : token;

/** Inverse of {@link encodeSecret}. */
export const decodeSecret = (stored: string): { token: string; appPassword?: string } => {
  const index = stored.indexOf(SECRET_SEPARATOR);
  if (index < 0) {
    return { token: stored };
  }
  const appPassword = stored.slice(index + SECRET_SEPARATOR.length);
  return { token: stored.slice(0, index), ...(appPassword.length > 0 ? { appPassword } : {}) };
};

const fromStored = (accessToken: AccessToken.AccessToken): Credentials => ({
  host: accessToken.source,
  account: accessToken.account,
  ...decodeSecret(accessToken.token),
});

/**
 * Service for accessing JMAP credentials.
 *
 * Mirrors `GoogleCredentials`: an operation invoked with a `Connection` composes
 * `fromConnection(ref)`; one invoked with an external-sync cursor composes
 * `fromAccessToken(cursor.spec.source)` directly (the cursor no longer relates to `Connection`).
 * Unlike Google, there is no database-credential fallback — a JMAP connection always carries host +
 * token in its token record.
 */
export class JmapCredentials extends Context.Service<JmapCredentials, Credentials>()('JmapCredentials') {
  /** Creates a credentials layer from an AccessToken ref. Loads its `source` (host), `account`, `token`. */
  static fromAccessToken = (accessTokenRef: Ref.Ref<AccessToken.AccessToken>) =>
    Layer.effect(
      JmapCredentials,
      Effect.gen(function* () {
        const accessToken = yield* Database.load(accessTokenRef);
        log('using access token', { source: accessToken.source });
        return fromStored(accessToken);
      }),
    );

  /** Creates a credentials layer from a Connection ref. Loads its `accessToken`'s host/account/token. */
  static fromConnection = (connectionRef: Ref.Ref<Connection.Connection>) =>
    Layer.effect(
      JmapCredentials,
      Effect.gen(function* () {
        const connection = yield* Database.load(connectionRef);
        const accessToken = yield* Database.load(Connection.getAccessToken(connection));
        log('using connection access token', { source: accessToken.source });
        return fromStored(accessToken);
      }),
    );

  /** Creates a credentials layer from explicit values (credential-form validation and tests). */
  static fromValues = (values: { host: string; account?: string; token: string; appPassword?: string }) =>
    Layer.succeed(JmapCredentials, {
      host: values.host,
      account: values.account,
      token: values.token,
      ...(values.appPassword ? { appPassword: values.appPassword } : {}),
    });
}
