//
// Copyright 2026 DXOS.org
//

//
// Protocol-agnostic calendar model. JMAP Calendars and CalDAV each normalize their wire format into
// these shapes, so the sync and the mapper never know which protocol served them.
//

/** A remote calendar the account can sync. */
export type RemoteCalendar = {
  /** Foreign id: the JMAP `Calendar.id`, or the CalDAV collection href. */
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly color?: string;
};

/** A participant (organizer or attendee). */
export type RemoteParticipant = {
  readonly email: string;
  readonly name?: string;
};

/** One event, normalized. A recurring series is its master: instances are not expanded. */
export type RemoteEvent = {
  /** Foreign id: the JMAP `CalendarEvent.id`, or the CalDAV resource href. */
  readonly id: string;
  /** The iCalendar UID shared by every copy of the event. */
  readonly uid?: string;
  readonly title?: string;
  readonly description?: string;
  readonly location?: string;
  /** `YYYY-MM-DD` when {@link allDay}, else an ISO-8601 UTC instant. */
  readonly start: string;
  /** Exclusive end, in the same form as {@link start}. */
  readonly end: string;
  readonly allDay: boolean;
  readonly status?: 'confirmed' | 'tentative' | 'cancelled';
  readonly organizer?: RemoteParticipant;
  readonly attendees: readonly RemoteParticipant[];
  /** Last-modified instant (ISO-8601), when the server reports one. */
  readonly updated?: string;
  readonly recurring?: boolean;
};

/** A time window `[start, end)` as ISO-8601 instants. */
export type Window = {
  readonly start: string;
  readonly end: string;
};

/** Events in a window plus the position to ask for changes from next time (absent: no delta support). */
export type EventListing = {
  readonly events: readonly RemoteEvent[];
  readonly token?: string;
};

/** Events changed or removed since a sync position, and the position to resume from. */
export type EventChanges = {
  readonly changed: readonly RemoteEvent[];
  /** Foreign ids of removed events. */
  readonly removed: readonly string[];
  readonly token: string;
};
