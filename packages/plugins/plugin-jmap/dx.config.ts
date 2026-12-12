//
// Copyright 2026 DXOS.org
//

import * as ActivationEvent from '@dxos/app-framework/ActivationEvent';
import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppActivationEvents from '@dxos/app-toolkit/AppActivationEvents';
import * as AppCapability from '@dxos/app-toolkit/AppCapability';
import * as ConnectorEvents from '@dxos/plugin-connector/ConnectorEvents';
import * as ConnectorSpec from '@dxos/plugin-connector/ConnectorSpec';
import * as InboxCapabilities from '@dxos/plugin-inbox/InboxCapabilities';
import * as InboxEvents from '@dxos/plugin-inbox/InboxEvents';
import { trim } from '@dxos/util';

import { JmapNamespace } from './src/namespace.ts';

// Annotated: the capability modules import `meta` from here, so inferring it would be circular.
const config: Plugin.PluginConfig = Plugin.config({
  plugin: {
    key: JmapNamespace.key,
    name: 'JMAP',
    author: 'DXOS',
    source: 'https://github.com/dxos/dxos/tree/main/packages/plugins/plugin-jmap',
    description: trim`
      Syncs mail, calendars and contacts from any JMAP server (RFC 8620) into local-first Mailboxes,
      Calendars and Person objects. Fastmail is the canonical provider; the session is discovered at the
      well-known JMAP endpoint on the host you supply.

      Headless: this plugin contributes the JMAP mail, calendar and contacts connectors, their
      credential forms, and the sync, send, discovery and materialize operations. The mailbox and
      calendar types, their UI, and the provider-agnostic sync harness belong to the Inbox plugin, which
      this one depends on.

      Credentials are a host, an account email, and a Bearer API token, validated against the live
      session when the form is submitted — no OAuth. Contacts use JMAP Contacts (RFC 9610), so the token
      must grant contacts. Calendars use JMAP Calendars when the session offers them, else CalDAV, which
      needs an app password. Calendar and contact sync is read-only, like Google's.

      Sync is incremental: after the first run the server's state string (or CalDAV sync-token) drives
      a bounded delta per run. Mail folder and keyword changes reconcile against messages already in the
      feed; a changed calendar event replaces its copy and a deleted one leaves the feed.
    `,
    dependsOn: ['org.dxos.plugin.inbox'],
    icon: { key: 'ph--envelope-simple-open--regular', hue: 'green' },
    tags: ['alpha', 'connector'],
  },
  modules: [
    Capability.lazyModule(
      'JmapConnector',
      { provides: [ConnectorSpec.Connector], activatesOn: ConnectorEvents.Start },
      () => import('./src/capabilities/connector.ts', { with: { type: 'module-url' } }),
    ),
    Capability.lazyModule(
      'JmapMailSend',
      // Read by the inbox compose/reply views and by the assistant's send skill.
      {
        provides: [InboxCapabilities.MailSendOperation],
        activatesOn: ActivationEvent.oneOf(InboxEvents.Start, AppActivationEvents.AssistantStart),
      },
      () => import('./src/capabilities/mail-send.ts', { with: { type: 'module-url' } }),
    ),
    AppCapability.operationHandler(
      () => import('./src/capabilities/operation-handler.ts', { with: { type: 'module-url' } }),
      {
        activatesOn: ActivationEvents.Idle,
      },
    ),
    AppCapability.translations(() => import('./src/translations.ts', { with: { type: 'module-url' } })),
  ],
});

export const { meta, make } = config;

export default config;
