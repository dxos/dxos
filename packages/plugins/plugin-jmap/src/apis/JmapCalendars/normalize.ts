//
// Copyright 2026 DXOS.org
//

import {
  type RemoteEvent,
  type RemoteParticipant,
  addDaysToDate,
  durationMs,
  formatDate,
  parseDuration,
  parseLocalDateTime,
  zonedToUtc,
} from '../Calendars/index.ts';
import { type CalendarEvent, type Participant } from './types.ts';

const MAILTO = /^mailto:/i;

/** A participant's address: `email`, else the `imip` delivery URI. */
const participantEmail = (participant: Participant): string | undefined => {
  if (participant.email) {
    return participant.email;
  }
  const imip = participant.sendTo?.imip;
  return imip && MAILTO.test(imip) ? imip.replace(MAILTO, '') : undefined;
};

const toParticipant = (participant: Participant): RemoteParticipant | undefined => {
  const email = participantEmail(participant);
  return email ? { email, ...(participant.name ? { name: participant.name } : {}) } : undefined;
};

const asStatus = (status: string | null | undefined): RemoteEvent['status'] =>
  status === 'confirmed' || status === 'tentative' || status === 'cancelled' ? status : undefined;

/**
 * Normalizes a JSCalendar event. Undefined when it has no usable start. All-day events
 * (`showWithoutTime`) keep calendar dates; timed events resolve `start` in `timeZone` (floating time
 * is read as UTC) unless the server already supplied `utcStart`/`utcEnd`.
 */
export const toRemoteEvent = (event: CalendarEvent): RemoteEvent | undefined => {
  const local = event.start ? parseLocalDateTime(event.start) : undefined;
  if (!local) {
    return undefined;
  }
  const duration = event.duration ? parseDuration(event.duration) : undefined;
  const allDay = event.showWithoutTime === true;

  let start: string;
  let end: string;
  if (allDay) {
    start = formatDate(local.year, local.month, local.day);
    end = addDaysToDate(start, Math.max(1, duration?.days ?? 1));
  } else {
    const startMs = event.utcStart ? Date.parse(event.utcStart) : zonedToUtc(local, event.timeZone ?? undefined);
    const endMs = event.utcEnd ? Date.parse(event.utcEnd) : startMs + (duration ? durationMs(duration) : 0);
    start = new Date(startMs).toISOString();
    end = new Date(endMs).toISOString();
  }

  const participants = Object.values(event.participants ?? {});
  const owner = participants.find((participant) => participant.roles?.owner);
  const replyTo = event.replyTo?.imip;
  const organizer =
    (owner ? toParticipant(owner) : undefined) ??
    (replyTo && MAILTO.test(replyTo) ? { email: replyTo.replace(MAILTO, '') } : undefined);
  const attendees = participants
    .filter((participant) => participant !== owner && (participant.roles?.attendee ?? true))
    .map(toParticipant)
    .filter((participant): participant is RemoteParticipant => participant !== undefined);

  const location = Object.values(event.locations ?? {}).find((candidate) => candidate.name)?.name ?? undefined;
  const status = asStatus(event.status);

  return {
    id: event.id,
    ...(event.uid ? { uid: event.uid } : {}),
    ...(event.title ? { title: event.title } : {}),
    ...(event.description ? { description: event.description } : {}),
    ...(location ? { location } : {}),
    start,
    end,
    allDay,
    ...(status ? { status } : {}),
    ...(organizer ? { organizer } : {}),
    attendees,
    ...(event.updated ? { updated: event.updated } : {}),
    ...(event.recurrenceRules && event.recurrenceRules.length > 0 ? { recurring: true } : {}),
  };
};
