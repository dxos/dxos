//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Obj, Ref } from '@dxos/echo';
import { type Resolver, resolve } from '@dxos/extractor';
import { Event, Person } from '@dxos/types';

import { type Calendars } from '#apis';

import { JMAP_DOMAIN } from '../../constants.ts';

/**
 * Maps a normalized remote event (JMAP or CalDAV) to an ECHO Event, stamped with its foreign id.
 * Cancelled events map to null, as in the Google mapper. Attendees resolve to known `Person`s by email.
 */
export const mapEvent: (event: Calendars.RemoteEvent) => Effect.Effect<Event.Event | null, never, Resolver> = Effect.fn(
  function* (event: Calendars.RemoteEvent) {
    if (event.status === 'cancelled') {
      return null;
    }

    // `Event.owner` is required but its fields are optional; absent keys are omitted, never `undefined`
    // (ECHO stores `undefined` as null, which fails schema decode).
    const owner = event.organizer
      ? { email: event.organizer.email, ...(event.organizer.name ? { name: event.organizer.name } : {}) }
      : {};

    const attendees = yield* Effect.forEach(event.attendees, (attendee) =>
      Effect.gen(function* () {
        const contact = yield* resolve(Person.Person, { email: attendee.email });
        return {
          email: attendee.email,
          ...(attendee.name ? { name: attendee.name } : {}),
          ...(contact ? { contact: Ref.make(contact) } : {}),
        };
      }),
    );

    return Event.make({
      [Obj.Meta]: { keys: [{ source: JMAP_DOMAIN, id: event.id }] },
      ...(event.title ? { title: event.title } : {}),
      ...(event.description ? { description: event.description } : {}),
      ...(event.allDay ? { allDay: true } : {}),
      // A free-text location is one address line; the Google writer joins address parts the same way.
      ...(event.location ? { location: { street: event.location } } : {}),
      owner,
      attendees,
      startDate: event.start,
      endDate: event.end,
    });
  },
);
