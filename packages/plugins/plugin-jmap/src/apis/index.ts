//
// Copyright 2026 DXOS.org
//

// Jmap: shared JMAP core — session, transport, Filter/Session/Response types.
export * as Jmap from './Jmap/index.ts';
// JmapMail: mail-specific helpers and types (mailboxGet, emailQuery, Email, Mailbox, …).
export * as JmapMail from './JmapMail/index.ts';
// JmapContacts: JMAP Contacts (RFC 9610) — address books and JSContact cards.
export * as JmapContacts from './JmapContacts/index.ts';
// JmapCalendars: JMAP Calendars — calendars and JSCalendar events.
export * as JmapCalendars from './JmapCalendars/index.ts';
// CalDav: CalDAV (RFC 4791/6578) transport and the iCalendar reader, the calendar fallback.
export * as CalDav from './CalDav/index.ts';
// Calendars: the protocol-agnostic calendar model both calendar protocols normalize into.
export * as Calendars from './Calendars/index.ts';
