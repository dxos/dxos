//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

//
// JMAP Calendars (draft-ietf-jmap-calendars) over JSCalendar events (RFC 8984). Decoding is lenient —
// every property optional and nullable — since only the properties the normalizer reads matter.
//

/** A calendar (JMAP Calendars §4). */
export const Calendar = Schema.Struct({
  id: Schema.String,
  name: Schema.optional(Schema.NullOr(Schema.String)),
  description: Schema.optional(Schema.NullOr(Schema.String)),
  color: Schema.optional(Schema.NullOr(Schema.String)),
  isSubscribed: Schema.optional(Schema.NullOr(Schema.Boolean)),
});
export type Calendar = Schema.Schema.Type<typeof Calendar>;

/** A JSCalendar participant (RFC 8984 §4.4.6). */
export const Participant = Schema.Struct({
  name: Schema.optional(Schema.NullOr(Schema.String)),
  email: Schema.optional(Schema.NullOr(Schema.String)),
  /** Delivery URIs by method; `imip` carries a `mailto:` address. */
  sendTo: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Schema.String))),
  roles: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Schema.Boolean))),
});
export type Participant = Schema.Schema.Type<typeof Participant>;

/** A JSCalendar location (RFC 8984 §4.2.5). */
export const Location = Schema.Struct({
  name: Schema.optional(Schema.NullOr(Schema.String)),
  description: Schema.optional(Schema.NullOr(Schema.String)),
});
export type Location = Schema.Schema.Type<typeof Location>;

/** A calendar event (JMAP Calendars §5, JSCalendar `Event`). */
export const CalendarEvent = Schema.Struct({
  id: Schema.String,
  uid: Schema.optional(Schema.NullOr(Schema.String)),
  calendarIds: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Schema.Boolean))),
  title: Schema.optional(Schema.NullOr(Schema.String)),
  description: Schema.optional(Schema.NullOr(Schema.String)),
  locations: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Location))),
  /** Wall-clock start (`LocalDateTime`), interpreted in {@link timeZone}. */
  start: Schema.optional(Schema.NullOr(Schema.String)),
  /** IANA zone; null means floating time. */
  timeZone: Schema.optional(Schema.NullOr(Schema.String)),
  duration: Schema.optional(Schema.NullOr(Schema.String)),
  /** All-day event. */
  showWithoutTime: Schema.optional(Schema.NullOr(Schema.Boolean)),
  status: Schema.optional(Schema.NullOr(Schema.String)),
  participants: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Participant))),
  replyTo: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Schema.String))),
  recurrenceRules: Schema.optional(Schema.NullOr(Schema.Array(Schema.Unknown))),
  /** Server-computed UTC bounds, when the server offers them. */
  utcStart: Schema.optional(Schema.NullOr(Schema.String)),
  utcEnd: Schema.optional(Schema.NullOr(Schema.String)),
  updated: Schema.optional(Schema.NullOr(Schema.String)),
});
export type CalendarEvent = Schema.Schema.Type<typeof CalendarEvent>;

//
// Method-result schemas.
//

export const CalendarGetResult = Schema.Struct({
  accountId: Schema.optional(Schema.String),
  state: Schema.optional(Schema.String),
  list: Schema.Array(Calendar),
  notFound: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
});
export type CalendarGetResult = Schema.Schema.Type<typeof CalendarGetResult>;

export const CalendarEventGetResult = Schema.Struct({
  accountId: Schema.optional(Schema.String),
  state: Schema.optional(Schema.String),
  list: Schema.Array(CalendarEvent),
  notFound: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
});
export type CalendarEventGetResult = Schema.Schema.Type<typeof CalendarEventGetResult>;
