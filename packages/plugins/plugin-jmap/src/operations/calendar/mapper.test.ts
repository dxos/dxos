//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import { Obj } from '@dxos/echo';
import * as InboxResolver from '@dxos/extractor-lib';
import { Person } from '@dxos/types';

import { CalDav, type Calendars, JmapCalendars } from '#apis';

import { JMAP_DOMAIN } from '../../constants.ts';
import { mapEvent } from './mapper.ts';

const ics = (...lines: string[]) =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//test//EN', ...lines, 'END:VCALENDAR'].join('\r\n');

const parse = (id: string, body: string): Calendars.RemoteEvent => {
  const event = CalDav.parseEventResource(id, body);
  if (!event) {
    throw new Error('expected a parsed event');
  }
  return event;
};

const normalize = (event: JmapCalendars.CalendarEvent): Calendars.RemoteEvent => {
  const remote = JmapCalendars.toRemoteEvent(event);
  if (!remote) {
    throw new Error('expected a normalized event');
  }
  return remote;
};

describe('iCalendar VEVENT → Event', () => {
  it.effect(
    'maps a timed event in a TZID zone to UTC, with organizer, attendees and escaped text',
    Effect.fnUntraced(function* ({ expect }) {
      const remote = parse(
        '/dav/calendars/user/me/cal-1/standup.ics',
        ics(
          'BEGIN:VEVENT',
          'UID:standup-1@example.com',
          'DTSTAMP:20260101T090000Z',
          'LAST-MODIFIED:20260102T100000Z',
          'DTSTART;TZID=America/New_York:20260715T093000',
          'DTEND;TZID=America/New_York:20260715T100000',
          'SUMMARY:Standup\\, daily',
          'DESCRIPTION:Line one\\nLine two with a folded',
          '  continuation',
          'LOCATION:Room 4',
          'ORGANIZER;CN="Alice Example":mailto:alice@example.com',
          'ATTENDEE;CN=Bob;PARTSTAT=ACCEPTED:mailto:bob@example.com',
          'ATTENDEE;PARTSTAT=NEEDS-ACTION:mailto:alice@example.com',
          'END:VEVENT',
        ),
      );
      expect(remote.start).toBe('2026-07-15T13:30:00.000Z');
      expect(remote.end).toBe('2026-07-15T14:00:00.000Z');
      expect(remote.updated).toBe('2026-01-02T10:00:00.000Z');

      const event = yield* mapEvent(remote);
      if (!event) {
        throw new Error('expected an event');
      }
      expect(event.title).toBe('Standup, daily');
      expect(event.description).toBe('Line one\nLine two with a folded continuation');
      expect(event.location).toEqual({ street: 'Room 4' });
      expect(event.allDay).toBeUndefined();
      expect(event.owner).toEqual({ email: 'alice@example.com', name: 'Alice Example' });
      // The organizer's own ATTENDEE line is not repeated as an attendee.
      expect(event.attendees.map((attendee) => attendee.email)).toEqual(['bob@example.com']);
      expect(Obj.getKeys(event, JMAP_DOMAIN)).toEqual([
        { source: JMAP_DOMAIN, id: '/dav/calendars/user/me/cal-1/standup.ics' },
      ]);
    }, Effect.provide(InboxResolver.Mock())),
  );

  it.effect(
    'applies the zone offset in effect on the date (winter vs summer)',
    Effect.fnUntraced(function* ({ expect }) {
      const winter = parse(
        'w',
        ics('BEGIN:VEVENT', 'UID:w', 'DTSTART;TZID=Europe/London:20260115T090000', 'END:VEVENT'),
      );
      const summer = parse(
        's',
        ics('BEGIN:VEVENT', 'UID:s', 'DTSTART;TZID=Europe/London:20260615T090000', 'END:VEVENT'),
      );
      expect(winter.start).toBe('2026-01-15T09:00:00.000Z');
      expect(summer.start).toBe('2026-06-15T08:00:00.000Z');
      // No DTEND or DURATION on a DATE-TIME start: a zero-length event.
      expect(summer.end).toBe(summer.start);
    }),
  );

  it.effect(
    'strips a vendor TZID prefix and honours DURATION',
    Effect.fnUntraced(function* ({ expect }) {
      const remote = parse(
        'v',
        ics(
          'BEGIN:VEVENT',
          'UID:v',
          'DTSTART;TZID=/mozilla.org/20050126_1/Europe/Berlin:20260310T120000',
          'DURATION:PT1H30M',
          'END:VEVENT',
        ),
      );
      expect(remote.start).toBe('2026-03-10T11:00:00.000Z');
      expect(remote.end).toBe('2026-03-10T12:30:00.000Z');
    }),
  );

  it.effect(
    'maps an all-day DATE event to calendar dates with an exclusive end',
    Effect.fnUntraced(function* ({ expect }) {
      const withEnd = parse(
        'a',
        ics(
          'BEGIN:VEVENT',
          'UID:a',
          'DTSTART;VALUE=DATE:20260401',
          'DTEND;VALUE=DATE:20260403',
          'SUMMARY:Trip',
          'END:VEVENT',
        ),
      );
      const event = yield* mapEvent(withEnd);
      expect(event?.allDay).toBe(true);
      expect(event?.startDate).toBe('2026-04-01');
      expect(event?.endDate).toBe('2026-04-03');
      // An organizer-less event still maps, with an empty owner.
      expect(event?.owner).toEqual({});

      const withoutEnd = parse('b', ics('BEGIN:VEVENT', 'UID:b', 'DTSTART;VALUE=DATE:20261231', 'END:VEVENT'));
      expect(withoutEnd.start).toBe('2026-12-31');
      expect(withoutEnd.end).toBe('2027-01-01');
    }, Effect.provide(InboxResolver.Mock())),
  );

  it.effect(
    'keeps the master of a recurring series and skips its overridden instances',
    Effect.fnUntraced(function* ({ expect }) {
      const remote = parse(
        'r',
        ics(
          'BEGIN:VEVENT',
          'UID:series',
          'RECURRENCE-ID:20260108T090000Z',
          'DTSTART:20260108T100000Z',
          'SUMMARY:Moved instance',
          'END:VEVENT',
          'BEGIN:VEVENT',
          'UID:series',
          'DTSTART:20260101T090000Z',
          'DTEND:20260101T093000Z',
          'RRULE:FREQ=WEEKLY',
          'SUMMARY:Weekly',
          'END:VEVENT',
        ),
      );
      expect(remote.title).toBe('Weekly');
      expect(remote.recurring).toBe(true);
      expect(remote.start).toBe('2026-01-01T09:00:00.000Z');
    }),
  );

  it.effect(
    'drops a cancelled event',
    Effect.fnUntraced(function* ({ expect }) {
      const remote = parse(
        'c',
        ics('BEGIN:VEVENT', 'UID:c', 'DTSTART:20260101T090000Z', 'STATUS:CANCELLED', 'END:VEVENT'),
      );
      expect(yield* mapEvent(remote)).toBeNull();
    }, Effect.provide(InboxResolver.Mock())),
  );
});

describe('JMAP CalendarEvent → Event', () => {
  it.effect(
    'resolves the start in its time zone, adds the duration, and splits owner from attendees',
    Effect.fnUntraced(function* ({ expect }) {
      const bob = Person.make({ fullName: 'Bob', emails: [{ value: 'bob@example.com' }] });
      const remote = normalize({
        id: 'ev-1',
        uid: 'ev-1@example.com',
        calendarIds: { 'cal-1': true },
        title: 'Planning',
        description: 'Quarterly planning',
        locations: { l1: { name: 'HQ' } },
        start: '2026-07-15T09:30:00',
        timeZone: 'America/Los_Angeles',
        duration: 'PT2H',
        participants: {
          p1: { name: 'Alice', email: 'alice@example.com', roles: { owner: true, attendee: true } },
          p2: { name: 'Bob', sendTo: { imip: 'mailto:bob@example.com' }, roles: { attendee: true } },
        },
        updated: '2026-07-01T00:00:00Z',
      });
      expect(remote.start).toBe('2026-07-15T16:30:00.000Z');
      expect(remote.end).toBe('2026-07-15T18:30:00.000Z');

      const event = yield* mapEvent(remote).pipe(Effect.provide(InboxResolver.Mock({ people: [bob] })));
      if (!event) {
        throw new Error('expected an event');
      }
      expect(event.title).toBe('Planning');
      expect(event.location).toEqual({ street: 'HQ' });
      expect(event.owner).toEqual({ email: 'alice@example.com', name: 'Alice' });
      expect(event.attendees).toHaveLength(1);
      expect(event.attendees[0]?.email).toBe('bob@example.com');
      // The attendee resolves to the known Person.
      expect(event.attendees[0]?.contact?.target).toBe(bob);
      expect(Obj.getKeys(event, JMAP_DOMAIN)).toEqual([{ source: JMAP_DOMAIN, id: 'ev-1' }]);
    }),
  );

  it.effect(
    'maps an all-day event (showWithoutTime) to dates',
    Effect.fnUntraced(function* ({ expect }) {
      const event = yield* mapEvent(
        normalize({ id: 'ev-2', start: '2026-05-01T00:00:00', showWithoutTime: true, duration: 'P3D' }),
      );
      expect(event?.allDay).toBe(true);
      expect(event?.startDate).toBe('2026-05-01');
      expect(event?.endDate).toBe('2026-05-04');
    }, Effect.provide(InboxResolver.Mock())),
  );

  it.effect(
    'prefers server-computed UTC bounds and reads floating time as UTC',
    Effect.fnUntraced(function* ({ expect }) {
      const computed = normalize({
        id: 'ev-3',
        start: '2026-01-01T09:00:00',
        timeZone: 'Asia/Tokyo',
        utcStart: '2026-01-01T00:00:00Z',
        utcEnd: '2026-01-01T01:00:00Z',
      });
      expect(computed.start).toBe('2026-01-01T00:00:00.000Z');
      expect(computed.end).toBe('2026-01-01T01:00:00.000Z');

      const floating = normalize({ id: 'ev-4', start: '2026-01-01T09:00:00', timeZone: null, duration: 'PT30M' });
      expect(floating.start).toBe('2026-01-01T09:00:00.000Z');
      expect(floating.end).toBe('2026-01-01T09:30:00.000Z');
    }),
  );

  it.effect(
    'skips an event without a start and drops a cancelled one',
    Effect.fnUntraced(function* ({ expect }) {
      expect(JmapCalendars.toRemoteEvent({ id: 'ev-5', title: 'No start' })).toBeUndefined();
      const cancelled = normalize({ id: 'ev-6', start: '2026-01-01T09:00:00', status: 'cancelled' });
      expect(yield* mapEvent(cancelled)).toBeNull();
    }, Effect.provide(InboxResolver.Mock())),
  );
});
