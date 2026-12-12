//
// Copyright 2026 DXOS.org
//

import { describe, it, test } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import { Jmap } from '#apis';
import { decodeSecret } from '#services';

import { JMAP_DEFAULT_HOST } from '../constants.ts';
import { JmapAppPasswordRequiredError, JmapCapabilityMissingError } from '../errors.ts';
import {
  buildJmapCredential,
  checkRequirement,
  jmapCalendarCredentialForm,
  jmapCredentialForm,
} from './credential-form.ts';

const session = (username?: string): Jmap.Session => ({
  apiUrl: 'https://api.fastmail.com/jmap/api/',
  downloadUrl: 'https://api.fastmail.com/jmap/download/{accountId}/{blobId}/{name}?type={type}',
  primaryAccounts: { 'urn:ietf:params:jmap:mail': 'u1' },
  username,
});

const connector = { id: 'jmap-mail', label: 'JMAP Mail' };

describe('jmapCredentialForm', () => {
  test('defaults the host to the Fastmail endpoint', ({ expect }) => {
    expect(jmapCredentialForm.defaultValues?.host).toBe(JMAP_DEFAULT_HOST);
  });

  test('builds an AccessToken + Connection from the form email', ({ expect }) => {
    const { accessToken, connection } = buildJmapCredential({
      host: 'mail.example.com',
      email: 'me@example.com',
      token: 'secret',
      session: session('login@example.com'),
      connector,
    });
    expect(accessToken.source).toBe('mail.example.com');
    expect(accessToken.account).toBe('me@example.com');
    expect(accessToken.token).toBe('secret');
    expect(connection.connectorId).toBe('jmap-mail');
    expect(connection.name).toBe('JMAP Mail');
    expect(connection.accessToken).toBeDefined();
  });

  test('falls back to the session username when the email is blank', ({ expect }) => {
    const { accessToken } = buildJmapCredential({
      host: 'api.fastmail.com',
      email: '',
      token: 'secret',
      session: session('login@fastmail.com'),
      connector,
    });
    expect(accessToken.account).toBe('login@fastmail.com');
  });

  it.effect(
    'onValidate rejects an empty token before any network call',
    Effect.fnUntraced(function* ({ expect }) {
      const { onValidate } = jmapCredentialForm;
      if (!onValidate) {
        throw new Error('expected an onValidate hook');
      }
      const error = yield* Effect.flip(
        onValidate({
          values: { host: JMAP_DEFAULT_HOST, email: 'me@example.com', token: '' },
          connector: { id: 'jmap', source: JMAP_DEFAULT_HOST, kind: 'user' },
        }),
      );
      expect(error).toBeInstanceOf(Error);
    }),
  );

  test('stores an app password beside the token, and a token alone unchanged', ({ expect }) => {
    const withPassword = buildJmapCredential({
      host: 'api.fastmail.com',
      email: 'me@fastmail.com',
      token: 'secret',
      appPassword: 'app-pass',
      session: session(),
      connector,
    });
    expect(decodeSecret(withPassword.accessToken.token)).toEqual({ token: 'secret', appPassword: 'app-pass' });

    const tokenOnly = buildJmapCredential({ host: 'h', email: 'e', token: 'secret', session: session(), connector });
    expect(tokenOnly.accessToken.token).toBe('secret');
    expect(decodeSecret(tokenOnly.accessToken.token)).toEqual({ token: 'secret' });
  });

  test('only the calendar form offers an app password', ({ expect }) => {
    expect(jmapCalendarCredentialForm.defaultValues).toHaveProperty('appPassword');
    expect(jmapCredentialForm.defaultValues).not.toHaveProperty('appPassword');
  });

  it.effect(
    'checkRequirement: contacts need the contacts capability; calendars need JMAP calendars or an app password',
    Effect.fnUntraced(function* ({ expect }) {
      const mailOnly = session('me@fastmail.com');
      const withContacts: Jmap.Session = {
        ...mailOnly,
        primaryAccounts: { ...mailOnly.primaryAccounts, [Jmap.CONTACTS_CAPABILITY]: 'u1' },
        capabilities: { [Jmap.CONTACTS_CAPABILITY]: {} },
      };
      const withCalendars: Jmap.Session = {
        ...mailOnly,
        primaryAccounts: { ...mailOnly.primaryAccounts, [Jmap.CALENDARS_CAPABILITY]: 'u1' },
      };

      expect(yield* Effect.flip(checkRequirement(mailOnly, 'contacts', ''))).toBeInstanceOf(JmapCapabilityMissingError);
      yield* checkRequirement(withContacts, 'contacts', '');

      expect(yield* Effect.flip(checkRequirement(mailOnly, 'calendars', ''))).toBeInstanceOf(
        JmapAppPasswordRequiredError,
      );
      yield* checkRequirement(mailOnly, 'calendars', 'app-pass');
      yield* checkRequirement(withCalendars, 'calendars', '');
    }),
  );
});
