//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import * as Capability from '@dxos/app-framework/Capability';
import * as Operation from '@dxos/compute/Operation';
import * as Trace from '@dxos/compute/Trace';
import { Database, DXN, Tag } from '@dxos/echo';
// Referenced in the emitted .d.ts of the operations (via `ConnectorSpec`'s schemas); importing it
// lets TypeScript name it (TS2883).
// eslint-disable-next-line unused-imports/no-unused-imports
import { Connection } from '@dxos/link';
import * as ConnectorSpec from '@dxos/plugin-connector/ConnectorSpec';
import * as Calendar from '@dxos/plugin-inbox/Calendar';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as MailSend from '@dxos/plugin-inbox/MailSend';
import { TagIndex } from '@dxos/schema';
// eslint-disable-next-line unused-imports/no-unused-imports
import { type Message } from '@dxos/types';

/**
 * This provider's operations.
 *
 * Defined here rather than in plugin-inbox so a deployment without this connector never sees them:
 * plugin-inbox owns the mail domain, each provider owns its own wire protocol.
 */

export const JmapSync = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.jmap.sync'),
    name: 'Sync JMAP',
    description: 'Sync emails from a JMAP server (e.g. Fastmail) to the mailbox feed.',
    icon: 'ph--arrows-clockwise--regular',
  },
  input: ConnectorSpec.SyncInput,
  output: Schema.Struct({
    newMessages: Schema.Number,
  }),
  // Capability (on-arrival extractors), Database (feed I/O), Trace (status) — provided by the invoker;
  // HTTP client and JMAP credentials are provided by the handler from the connection.
  services: [Capability.Service, Database.Service, Trace.TraceService],
  // Sync creates tags; on EDGE this plugin's bundle runs without plugin-inbox, which declares `Tag`.
  types: [Tag.Tag],
}).pipe(Operation.visible, Operation.idempotent);

export const MaterializeJmapTarget = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.jmap.materializeTarget'),
    name: 'Materialize JMAP Target',
    description: 'Create the local Mailbox bound to a JMAP connection.',
    icon: 'ph--envelope--regular',
  },
  input: ConnectorSpec.MaterializeTargetInput,
  output: ConnectorSpec.MaterializeTargetOutput,
  // The Mailbox it creates is plugin-inbox's type; declared so a host that loads this plugin alone (an EDGE bundle)
  // registers it before the handler writes one.
  types: [Mailbox.Mailbox],
});

export const JmapSend = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.jmap.send'),
    name: 'Send JMAP',
    description: 'Send an email via a JMAP server.',
    icon: 'ph--paper-plane-tilt--regular',
  },
  input: MailSend.Input,
  output: MailSend.Output,
}).pipe(Operation.visible);

export const GetJmapCalendars = Operation.make({
  // The handler provides `Database.layer(db)` itself, derived from the connection (composer's invoker
  // carries no per-space Database) — the Google `getCalendars` pattern.
  meta: {
    key: DXN.make('org.dxos.operation.jmap.getCalendars'),
    name: 'Get JMAP Calendars',
    description: 'Discover the calendars reachable from a JMAP connection (JMAP Calendars, or CalDAV as a fallback).',
    icon: 'ph--calendar--regular',
  },
  input: ConnectorSpec.GetSyncTargetsInput,
  output: ConnectorSpec.GetSyncTargetsOutput,
});

export const MaterializeJmapCalendarTarget = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.jmap.materializeCalendarTarget'),
    name: 'Materialize JMAP Calendar Target',
    description: 'Create the local Calendar bound to a selected JMAP or CalDAV calendar.',
    icon: 'ph--calendar--regular',
  },
  input: ConnectorSpec.MaterializeTargetInput,
  output: ConnectorSpec.MaterializeTargetOutput,
  // Registered with the invocation on EDGE, where this plugin's bundle runs without plugin-inbox, which declares them.
  types: [Calendar.Calendar, TagIndex.TagIndex],
});

export const JmapCalendarSync = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.jmap.syncCalendar'),
    name: 'Sync JMAP Calendar',
    description:
      'Sync events from a JMAP account (e.g. Fastmail), over JMAP Calendars when offered, else CalDAV. The initial sync lists a window of days around today; later syncs apply the server delta.',
    icon: 'ph--arrows-clockwise--regular',
  },
  input: Schema.Struct({
    ...ConnectorSpec.SyncInput.fields,
    syncBackDays: Schema.optional(Schema.Number),
    syncForwardDays: Schema.optional(Schema.Number),
  }),
  output: Schema.Struct({
    newEvents: Schema.Number,
  }),
  services: [Database.Service, Trace.TraceService],
}).pipe(Operation.visible);

export const GetJmapAddressBooks = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.jmap.getAddressBooks'),
    name: 'Get JMAP Address Books',
    description: 'Discover the address books reachable from a JMAP connection.',
    icon: 'ph--users--regular',
  },
  input: ConnectorSpec.GetSyncTargetsInput,
  output: ConnectorSpec.GetSyncTargetsOutput,
});

export const JmapContactsSync = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.jmap.syncContacts'),
    name: 'Sync JMAP Contacts',
    description: 'Sync contacts from a JMAP address book into Person objects in the space.',
    icon: 'ph--arrows-clockwise--regular',
  },
  input: ConnectorSpec.SyncInput,
  output: Schema.Struct({
    upserted: Schema.Number,
  }),
  services: [Database.Service, Trace.TraceService],
}).pipe(Operation.visible);
