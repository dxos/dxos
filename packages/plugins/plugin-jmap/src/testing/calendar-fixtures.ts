//
// Copyright 2026 DXOS.org
//

import { addDays, addHours } from 'date-fns';

import { type Calendars } from '#apis';
import { type CalendarDataset } from '#services';

export const TEST_CALENDAR_ID = 'cal-1';

/** A timed event `days` from `now`, one hour long. Deterministic for a given `now` and index. */
export const makeRemoteEvent = (
  index: number,
  { now = new Date(), days = index, updated = now }: { now?: Date; days?: number; updated?: Date } = {},
): Calendars.RemoteEvent => {
  const start = addDays(now, days);
  return {
    id: `event-${index}`,
    uid: `uid-${index}@test`,
    title: `Event ${index}`,
    description: `Generated event ${index}`,
    start: start.toISOString(),
    end: addHours(start, 1).toISOString(),
    allDay: false,
    organizer: { email: `organizer${index}@example.com`, name: `Organizer ${index}` },
    attendees: [{ email: `attendee${index}@example.com` }],
    updated: updated.toISOString(),
  };
};

export type GenerateCalendarDatasetOptions = {
  count?: number;
  /** Reference instant; the sync windows against the wall clock, so events are laid out around it. */
  now?: Date;
  /** Days between consecutive events. */
  strideDays?: number;
  calendarId?: string;
  /** Current sync position; omit for a server without deltas. */
  token?: string;
};

/** A {@link CalendarDataset} for `JmapCalendarApi.mock` — the JMAP peer of Google's `generateCalendarDataset`. */
export const generateCalendarDataset = ({
  count = 5,
  now = new Date(),
  strideDays = 1,
  calendarId = TEST_CALENDAR_ID,
  token,
}: GenerateCalendarDatasetOptions = {}): CalendarDataset => ({
  calendars: [{ id: calendarId, name: 'Personal' }],
  events: {
    [calendarId]: Array.from({ length: count }, (_unused, index) =>
      makeRemoteEvent(index, { now, days: index * strideDays }),
    ),
  },
  ...(token ? { token } : {}),
});
