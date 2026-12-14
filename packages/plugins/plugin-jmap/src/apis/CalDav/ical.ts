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
  zonedToUtc,
} from '../Calendars/index.ts';

//
// A minimal iCalendar (RFC 5545) reader: enough to normalize a VEVENT. Recurrences are not expanded;
// a series is read as its master, as the Google sync keeps one event per series.
//

/** One content line: `NAME;PARAM=value:VALUE`. */
export type Property = {
  readonly name: string;
  readonly params: Readonly<Record<string, string>>;
  readonly value: string;
};

/** A `BEGIN:X` … `END:X` block. */
export type Component = {
  readonly name: string;
  readonly properties: Property[];
  readonly components: Component[];
};

/** Splits a content line at the first `:` outside a quoted parameter value. */
const splitContentLine = (line: string): { head: string; value: string } | undefined => {
  let quoted = false;
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (char === '"') {
      quoted = !quoted;
    } else if (char === ':' && !quoted) {
      return { head: line.slice(0, index), value: line.slice(index + 1) };
    }
  }
  return undefined;
};

/** Splits on `;` outside quotes. */
const splitParams = (head: string): string[] => {
  const parts: string[] = [];
  let quoted = false;
  let current = '';
  for (const char of head) {
    if (char === '"') {
      quoted = !quoted;
      current += char;
    } else if (char === ';' && !quoted) {
      parts.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts;
};

const unquote = (value: string): string =>
  value.length >= 2 && value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1) : value;

/** Parses one unfolded content line; undefined for a malformed line. */
export const parseContentLine = (line: string): Property | undefined => {
  const split = splitContentLine(line);
  if (!split) {
    return undefined;
  }
  const [name, ...rawParams] = splitParams(split.head);
  const params: Record<string, string> = {};
  for (const param of rawParams) {
    const equals = param.indexOf('=');
    if (equals > 0) {
      params[param.slice(0, equals).toUpperCase()] = unquote(param.slice(equals + 1));
    }
  }
  return { name: name.toUpperCase(), params, value: split.value };
};

/** Parses an iCalendar stream into its top-level components (normally one VCALENDAR). */
export const parseICalendar = (text: string): Component[] => {
  // Unfold: a line break followed by a space or tab continues the previous line (RFC 5545 §3.1).
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const roots: Component[] = [];
  const stack: Component[] = [];
  for (const line of lines) {
    if (line.trim().length === 0) {
      continue;
    }
    const property = parseContentLine(line);
    if (!property) {
      continue;
    }
    if (property.name === 'BEGIN') {
      const component: Component = { name: property.value.trim().toUpperCase(), properties: [], components: [] };
      const parent = stack.at(-1);
      if (parent) {
        parent.components.push(component);
      } else {
        roots.push(component);
      }
      stack.push(component);
    } else if (property.name === 'END') {
      stack.pop();
    } else {
      stack.at(-1)?.properties.push(property);
    }
  }
  return roots;
};

/** Reverses TEXT escaping (RFC 5545 §3.3.11). */
export const unescapeText = (value: string): string =>
  value.replace(/\\([\;,nN])/g, (_match, char: string) => (char === 'n' || char === 'N' ? '\n' : char));

const property = (component: Component, name: string): Property | undefined =>
  component.properties.find((candidate) => candidate.name === name);

const text = (component: Component, name: string): string | undefined => {
  const value = property(component, name)?.value;
  return value !== undefined && value.length > 0 ? unescapeText(value) : undefined;
};

/** A DATE value (all-day) or a resolved instant. */
type DateValue = { readonly kind: 'date'; readonly date: string } | { readonly kind: 'instant'; readonly ms: number };

/**
 * Normalizes a TZID to an IANA zone name: unquoted, and stripped of the vendor path prefix some
 * clients add (`/mozilla.org/20050126_1/Europe/London` → `Europe/London`).
 */
export const normalizeTzid = (tzid: string): string => {
  const trimmed = unquote(tzid.trim());
  if (!trimmed.startsWith('/')) {
    return trimmed;
  }
  const segments = trimmed.split('/').filter((segment) => segment.length > 0);
  return segments.slice(-2).join('/');
};

/**
 * Reads a DATE or DATE-TIME property. A trailing `Z` is UTC; a `TZID` parameter is resolved in that
 * zone; a floating time (neither) is read as UTC.
 */
export const parseDateValue = (prop: Property): DateValue | undefined => {
  const value = prop.value.trim();
  const date = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  if (date || prop.params.VALUE === 'DATE') {
    if (!date) {
      return undefined;
    }
    return { kind: 'date', date: formatDate(Number(date[1]), Number(date[2]), Number(date[3])) };
  }
  const dateTime = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/.exec(value);
  if (!dateTime) {
    return undefined;
  }
  const local = {
    year: Number(dateTime[1]),
    month: Number(dateTime[2]),
    day: Number(dateTime[3]),
    hour: Number(dateTime[4]),
    minute: Number(dateTime[5]),
    second: Number(dateTime[6]),
  };
  const timeZone = dateTime[7] ? undefined : prop.params.TZID ? normalizeTzid(prop.params.TZID) : undefined;
  return { kind: 'instant', ms: zonedToUtc(local, timeZone) };
};

/** An ORGANIZER / ATTENDEE property as a participant; undefined unless it carries a `mailto:` address. */
const toParticipant = (prop: Property): RemoteParticipant | undefined => {
  const value = prop.value.trim();
  const email = /^mailto:/i.test(value) ? value.replace(/^mailto:/i, '') : prop.params.EMAIL;
  if (!email) {
    return undefined;
  }
  return { email, ...(prop.params.CN ? { name: prop.params.CN } : {}) };
};

const asStatus = (status: string | undefined): RemoteEvent['status'] => {
  switch (status?.toUpperCase()) {
    case 'CONFIRMED':
      return 'confirmed';
    case 'TENTATIVE':
      return 'tentative';
    case 'CANCELLED':
      return 'cancelled';
    default:
      return undefined;
  }
};

/** A DATE-TIME property as an ISO instant (LAST-MODIFIED, DTSTAMP). */
const instantOf = (component: Component, name: string): string | undefined => {
  const prop = property(component, name);
  const parsed = prop ? parseDateValue(prop) : undefined;
  return parsed?.kind === 'instant' ? new Date(parsed.ms).toISOString() : undefined;
};

/**
 * Normalizes one VEVENT. Undefined without a readable DTSTART. The end comes from DTEND, else
 * DURATION, else the RFC 5545 default: one day for a DATE start, zero length for a DATE-TIME start.
 */
export const veventToRemoteEvent = (id: string, vevent: Component): RemoteEvent | undefined => {
  const dtstart = property(vevent, 'DTSTART');
  const start = dtstart ? parseDateValue(dtstart) : undefined;
  if (!start) {
    return undefined;
  }
  const dtend = property(vevent, 'DTEND');
  const end = dtend ? parseDateValue(dtend) : undefined;
  const durationValue = property(vevent, 'DURATION')?.value;
  const duration = durationValue ? parseDuration(durationValue) : undefined;

  let startValue: string;
  let endValue: string;
  if (start.kind === 'date') {
    startValue = start.date;
    endValue = end?.kind === 'date' ? end.date : addDaysToDate(start.date, Math.max(1, duration ? duration.days : 1));
  } else {
    const endMs = end?.kind === 'instant' ? end.ms : start.ms + (duration ? durationMs(duration) : 0);
    startValue = new Date(start.ms).toISOString();
    endValue = new Date(endMs).toISOString();
  }

  const organizerProp = property(vevent, 'ORGANIZER');
  const organizer = organizerProp ? toParticipant(organizerProp) : undefined;
  const attendees = vevent.properties
    .filter((candidate) => candidate.name === 'ATTENDEE')
    .map(toParticipant)
    .filter((participant): participant is RemoteParticipant => participant !== undefined)
    .filter((participant) => participant.email.toLowerCase() !== organizer?.email.toLowerCase());

  const uid = text(vevent, 'UID');
  const title = text(vevent, 'SUMMARY');
  const description = text(vevent, 'DESCRIPTION');
  const location = text(vevent, 'LOCATION');
  const status = asStatus(property(vevent, 'STATUS')?.value);
  const updated = instantOf(vevent, 'LAST-MODIFIED') ?? instantOf(vevent, 'DTSTAMP');

  return {
    id,
    ...(uid ? { uid } : {}),
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    ...(location ? { location } : {}),
    start: startValue,
    end: endValue,
    allDay: start.kind === 'date',
    ...(status ? { status } : {}),
    ...(organizer ? { organizer } : {}),
    attendees,
    ...(updated ? { updated } : {}),
    ...(property(vevent, 'RRULE') ? { recurring: true } : {}),
  };
};

/**
 * Normalizes a calendar object resource (one `.ics`): its master VEVENT — the one without a
 * RECURRENCE-ID; overridden instances of a series share the resource and are skipped.
 */
export const parseEventResource = (id: string, ics: string): RemoteEvent | undefined => {
  const events = parseICalendar(ics)
    .flatMap((root) => (root.name === 'VCALENDAR' ? root.components : [root]))
    .filter((component) => component.name === 'VEVENT');
  const master = events.find((event) => !property(event, 'RECURRENCE-ID')) ?? events[0];
  return master ? veventToRemoteEvent(id, master) : undefined;
};
