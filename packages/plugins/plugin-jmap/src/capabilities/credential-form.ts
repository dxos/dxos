//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';

import { Format, Obj, Ref } from '@dxos/echo';
import { AccessToken, Connection } from '@dxos/link';
import * as ConnectorSpec from '@dxos/plugin-connector/ConnectorSpec';

import { Jmap } from '#apis';
import { JmapCredentials, encodeSecret } from '#services';

import { JMAP_DEFAULT_HOST } from '../constants.ts';
import {
  JmapApiError,
  JmapAppPasswordRequiredError,
  JmapCapabilityMissingError,
  JmapCredentialInvalidError,
} from '../errors.ts';

/**
 * Manual-credential form for the JMAP connectors. JMAP auth is a server-issued Bearer API token
 * (Fastmail: Settings → Privacy & Security → Integrations), outside any OAuth flow, so the host,
 * email, and token are collected directly. The calendar connector adds an optional app password,
 * used only when the account's calendars are served over CalDAV.
 */
const credentialFields = {
  host: Schema.String.annotate({
    title: 'Server',
    description: 'JMAP server host. The session is discovered at https://<host>/.well-known/jmap.',
  }),
  email: Schema.String.annotate({
    title: 'Email',
    description: 'Your email address / username on the JMAP server.',
  }),
  token: Schema.String.pipe(Format.FormatAnnotation.set(Format.TypeFormat.Password)).annotate({
    title: 'API token',
    description: 'A JMAP API token, sent as a Bearer credential.',
  }),
};

const JmapCredentialFormSchema = Schema.Struct(credentialFields);

const JmapCalendarCredentialFormSchema = Schema.Struct({
  ...credentialFields,
  appPassword: Schema.optional(
    Schema.String.pipe(Format.FormatAnnotation.set(Format.TypeFormat.Password)).annotate({
      title: 'App password',
      description:
        'Optional. Needed only when the server offers calendars over CalDAV rather than JMAP (Fastmail: Settings → Privacy & Security → App passwords).',
    }),
  ),
});

/** The fields every JMAP credential form shares; the calendar form adds `appPassword`. */
type CredentialValues = {
  readonly host: string;
  readonly email: string;
  readonly token: string;
  readonly appPassword?: string;
};

/** What the token must grant for the connector the form creates. */
type Requirement = 'mail' | 'calendars' | 'contacts';

const makeCredentialForm = <Values extends CredentialValues>(
  schema: ConnectorSpec.CredentialForm<Values>['schema'],
  defaultValues: Partial<Values>,
  requirement: Requirement,
): ConnectorSpec.CredentialForm<Values> => ({
  schema,
  defaultValues,
  // Validate against the live session before the dialog closes so a wrong host/token fails inline
  // (with a clear 401 message) instead of creating a Connection that errors on every later sync.
  onValidate: ({ values }) =>
    Effect.gen(function* () {
      const host = values.host.trim();
      const token = values.token.trim();
      if (host.length === 0) {
        return yield* Effect.fail(new JmapCredentialInvalidError({ message: 'Server host is required.' }));
      }
      if (token.length === 0) {
        return yield* Effect.fail(new JmapCredentialInvalidError({ message: 'API token is required.' }));
      }
      const session = yield* fetchSession(host, token);
      yield* checkRequirement(session, requirement, values.appPassword?.trim() ?? '');
    }),
  onSubmit: ({ values, connector }) =>
    Effect.gen(function* () {
      // Trim defensively: onValidate is optional and callers bypass it in tests.
      const host = values.host.trim();
      const email = values.email.trim();
      const token = values.token.trim();
      const appPassword = values.appPassword?.trim() ?? '';
      const session = yield* fetchSession(host, token);
      const { accessToken, connection } = buildJmapCredential({
        host,
        email,
        token,
        appPassword,
        session,
        connector,
      });
      return { kind: 'complete' as const, accessToken, connection };
    }),
});

/**
 * Fails when the session lacks what the connector needs: a token without the contacts scope for the
 * contacts connector, or neither JMAP calendars nor an app password (for CalDAV) for the calendar one.
 */
export const checkRequirement = (
  session: Jmap.Session,
  requirement: Requirement,
  appPassword: string,
): Effect.Effect<void, JmapCapabilityMissingError | JmapAppPasswordRequiredError> => {
  switch (requirement) {
    case 'contacts':
      return Jmap.accountFor(session, Jmap.CONTACTS_CAPABILITY)
        ? Effect.void
        : Effect.fail(new JmapCapabilityMissingError('contacts'));
    case 'calendars':
      return Jmap.accountFor(session, Jmap.CALENDARS_CAPABILITY) || appPassword.length > 0
        ? Effect.void
        : Effect.fail(new JmapAppPasswordRequiredError());
    case 'mail':
      return Effect.void;
  }
};

/** Credential form for the mail connector. */
export const jmapCredentialForm: ConnectorSpec.CredentialForm<Schema.Schema.Type<typeof JmapCredentialFormSchema>> =
  makeCredentialForm(JmapCredentialFormSchema, { host: JMAP_DEFAULT_HOST, email: '', token: '' }, 'mail');

/** Credential form for the contacts connector: the token must grant JMAP Contacts. */
export const jmapContactsCredentialForm: ConnectorSpec.CredentialForm<
  Schema.Schema.Type<typeof JmapCredentialFormSchema>
> = makeCredentialForm(JmapCredentialFormSchema, { host: JMAP_DEFAULT_HOST, email: '', token: '' }, 'contacts');

/** Credential form for the calendar connector, with the optional CalDAV app password. */
export const jmapCalendarCredentialForm: ConnectorSpec.CredentialForm<
  Schema.Schema.Type<typeof JmapCalendarCredentialFormSchema>
> = makeCredentialForm(
  JmapCalendarCredentialFormSchema,
  { host: JMAP_DEFAULT_HOST, email: '', token: '', appPassword: '' },
  'calendars',
);

/**
 * Builds the `AccessToken` (source = host, account = form email or session username) and `Connection`
 * for a validated JMAP credential. An app password rides in the token (see `encodeSecret`). Pure (no
 * DB), so the construction is unit-testable.
 */
export const buildJmapCredential = ({
  host,
  email,
  token,
  appPassword,
  session,
  connector,
}: {
  host: string;
  email: string;
  token: string;
  appPassword?: string;
  session: Jmap.Session;
  connector: { id?: string; label?: string };
}) => {
  const account = email.length > 0 ? email : session.username;
  const accessToken = Obj.make(AccessToken.AccessToken, {
    source: host,
    ...(account ? { account } : {}),
    token: encodeSecret({ token, appPassword }),
  });
  const connection = Connection.make({
    name: connector.label ?? 'JMAP',
    connectorId: connector.id,
    accessToken: Ref.make(accessToken),
  });
  return { accessToken, connection };
};

/** Discovers the JMAP session for the given host/token, surfacing a friendly message on 401. */
const fetchSession = (host: string, token: string) =>
  Jmap.getSession.pipe(
    Effect.provide(Layer.mergeAll(FetchHttpClient.layer, JmapCredentials.fromValues({ host, token }))),
    Effect.mapError((error) =>
      error instanceof JmapApiError && error.status === 401
        ? new JmapCredentialInvalidError({
            message: 'The JMAP server rejected the token (401). Check the host and API token and try again.',
          })
        : error instanceof Error
          ? error
          : new JmapCredentialInvalidError({ message: String(error) }),
    ),
  );
