//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as Trigger from '@dxos/compute/Trigger';
import { Type } from '@dxos/echo';
import * as ConnectorSpec from '@dxos/plugin-connector/ConnectorSpec';
import * as Calendar from '@dxos/plugin-inbox/Calendar';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as MailSync from '@dxos/plugin-inbox/MailSync';
import * as SyncOptions from '@dxos/plugin-inbox/SyncOptions';

import { JmapOperation } from '#types';

import {
  JMAP_CALENDAR_CONNECTOR_ID,
  JMAP_CONTACTS_CONNECTOR_ID,
  JMAP_DEFAULT_HOST,
  JMAP_MAIL_CONNECTOR_ID,
} from '../constants.ts';
import { jmapCalendarCredentialForm, jmapContactsCredentialForm, jmapCredentialForm } from './credential-form.ts';

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    return Capability.contribute(ConnectorSpec.Connector, [
      {
        id: JMAP_MAIL_CONNECTOR_ID,
        // Nominal default; the real `AccessToken.source` (host) is captured by the credential form.
        source: JMAP_DEFAULT_HOST,
        label: 'JMAP Mail',
        kind: 'user',
        // Non-OAuth: host + email + Bearer API token, validated against the live session on submit.
        credentialForm: jmapCredentialForm,
        sync: {
          operation: JmapOperation.JmapSync,
          // What this connector binds — how `Mailbox` discovers it without naming JMAP.
          targetTypename: Type.getTypename(Mailbox.Mailbox),
          // Single-target connector (the account inbox): no `getTargets`. The coordinator calls
          // `materializeTarget` (no remoteTarget) to create the Mailbox, then binds.
          materializeTarget: JmapOperation.MaterializeJmapTarget,
          optionsSchema: SyncOptions.SyncOptions,
          auto: MailSync.MAIL_AUTO_SYNC,
          trigger: Trigger.specTimer(MailSync.MAIL_SYNC_CRON),
          remote: MailSync.MAIL_REMOTE_SYNC,
        },
      },
      {
        id: JMAP_CALENDAR_CONNECTOR_ID,
        source: JMAP_DEFAULT_HOST,
        label: 'JMAP Calendar',
        kind: 'user',
        // Same token as mail, plus an optional app password for servers that offer calendars over CalDAV only.
        credentialForm: jmapCalendarCredentialForm,
        sync: {
          operation: JmapOperation.JmapCalendarSync,
          targetTypename: Type.getTypename(Calendar.Calendar),
          getTargets: JmapOperation.GetJmapCalendars,
          materializeTarget: JmapOperation.MaterializeJmapCalendarTarget,
          optionsSchema: SyncOptions.CalendarSyncOptions,
        },
      },
      {
        id: JMAP_CONTACTS_CONNECTOR_ID,
        source: JMAP_DEFAULT_HOST,
        label: 'JMAP Contacts',
        kind: 'user',
        credentialForm: jmapContactsCredentialForm,
        sync: {
          // Targetless, like Google Contacts: synced `Person` objects land directly in the space, one
          // binding per selected address book.
          operation: JmapOperation.JmapContactsSync,
          getTargets: JmapOperation.GetJmapAddressBooks,
        },
      },
    ]);
  }),
);
