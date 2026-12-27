//
// Copyright 2026 DXOS.org
//

import type * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import type { Database, Key, Obj, Ref } from '@dxos/echo';
import { Connection } from '@dxos/link';

import { ConnectorNamespace } from '../namespace.ts';

/** Result of {@link ConnectorCoordinator.createConnection}: OAuth draft (`oauth-started`), custom dialog or login-hint dialog (`dialog-opened`), or unused sync persist (`connection-created`). */
export type CreateConnectionResult =
  | { kind: 'oauth-started'; draftConnectionId: string }
  | { kind: 'dialog-opened' }
  | { kind: 'connection-created'; connectionId: string };

/** Result of {@link ConnectorCoordinator.createCustomConnection}. */
export type CreateCustomConnectionResult = { kind: 'connection-created'; connectionId: string };

/**
 * Connection creation + OAuth: plugin-scoped `window.message` listener survives UI teardown (unlike hook-only OAuth). OAuth keeps stubs in memory until callback; DB writes only after success.
 */
export type ConnectorCoordinator = {
  /**
   * Create flow entry: OAuth → in-memory stubs + popup, persist on callback; non-OAuth → `PROVIDER_FORM_DIALOG`, then {@link createCustomConnection}. `connectorId` selects the registry entry stored on the Connection.
   * Connectors with `oauth.requiresLoginHint` open `OAUTH_LOGIN_HINT_DIALOG`
   * unless a `loginHint` is supplied. Connectors with
   * `oauth.useRedirectFlow` persist the pending entry to `localStorage`
   * and open the auth URL in a new tab; finalize runs in the new tab via
   * the `/redirect/oauth` NavigationHandler.
   */
  createConnection: (input: {
    db: Database.Database;
    spaceId: Key.SpaceId;
    connectorId: string;
    /** Optional existing local object to bind as the connection's first sync target (e.g. mailbox/calendar); forwarded to `onTokenCreated` and sync-target UI. */
    existingTarget?: Ref.Ref<Obj.Unknown>;
    /** Connector-specific hint forwarded to Edge as `loginHint` (atproto handle / DID). */
    loginHint?: string;
  }) => Effect.Effect<CreateConnectionResult, Error>;
  /** Persist manual token + Connection after `PROVIDER_FORM_DIALOG`; same finalize path as OAuth (navigation). */
  createCustomConnection: (input: {
    db: Database.Database;
    connectorId: string;
    source: string;
    account?: string;
    token: string;
    name?: string;
  }) => Effect.Effect<CreateCustomConnectionResult, Error>;
  /**
   * Form-driven submit dispatched from the generic connector-form dialog.
   * Looks up the connector, runs `connector.credentialForm.onSubmit`, and
   * branches on the result: `complete` finalizes directly (non-OAuth);
   * `oauth` re-enters {@link createConnection} with `loginHint`.
   */
  submitCredentialForm: (input: {
    db: Database.Database;
    spaceId: Key.SpaceId;
    connectorId: string;
    values: unknown;
    /** Existing local object to bind as the connection's sync target (e.g. an empty mailbox); forwarded from the connect dropdown so the form binds it instead of materializing a fresh target. */
    existingTarget?: Ref.Ref<Obj.Unknown>;
  }) => Effect.Effect<CreateConnectionResult, Error>;
  /**
   * Finalize a redirect-flow OAuth callback received via `/redirect/oauth`.
   * Restores the pending entry from `localStorage`, builds the
   * `AccessToken` + `Connection`, and runs the standard finalize path.
   * Called by the plugin NavigationHandler.
   */
  finalizeRedirectFlow: (input: { accessTokenId: string; accessToken: string }) => Effect.Effect<void, Error>;
  /**
   * Re-run OAuth for an existing connection and replace its {@link AccessToken}
   * value in place. The Connection and its {@link Cursor} objects (and their
   * sync progress) are preserved — only the credential is refreshed. Reuses the
   * same popup / redirect machinery as {@link createConnection}, keyed by the
   * existing access-token id so Edge routes the callback back to it.
   *
   * OAuth-only: fails with `ConnectionNotReauthenticatableError` when the
   * connection's connector declares no `oauth` flow (non-OAuth connections must
   * be recreated instead).
   */
  reauthenticate: (input: {
    db: Database.Database;
    connection: Ref.Ref<Connection.Connection>;
  }) => Effect.Effect<void, Error>;
  /**
   * Apply the user's changes to a connection's sync cursors: materialize + bind the
   * `selected` targets that are not bound (binding the first to `existingTarget` when
   * supplied), remove the cursors of the `stopped` ones. Targets in neither list are
   * left alone, so a binding that someone else changes meanwhile is not lost. Owns the
   * connector-registry lookup + `materializeTarget` call, so it lives on the
   * coordinator rather than as a standalone operation.
   */
  setCursors: (input: {
    db: Database.Database;
    connection: Ref.Ref<Connection.Connection>;
    selected: ReadonlyArray<{ externalId: string; name?: string }>;
    /** Remote ids to stop syncing. */
    stopped: ReadonlyArray<string>;
    existingTarget?: Ref.Ref<Obj.Unknown>;
  }) => Effect.Effect<{ added: number; removed: number }, Error>;
};

export const ConnectorCoordinator = Capability.makeSingleton<ConnectorCoordinator>()(
  `${ConnectorNamespace.key}.capability.connectorCoordinator`,
);
