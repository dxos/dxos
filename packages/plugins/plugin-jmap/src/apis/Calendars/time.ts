//
// Copyright 2026 DXOS.org
//

/** Calendar fields of a wall-clock time, months 1-based. */
export type LocalDateTime = {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Offset (ms, local minus UTC) of `timeZone` at `instant`; undefined for a zone the runtime does not know. */
const zoneOffset = (instant: number, timeZone: string): number | undefined => {
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return undefined;
  }
  const parts = formatter.formatToParts(new Date(instant));
  const field = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    field('year'),
    field('month') - 1,
    field('day'),
    field('hour'),
    field('minute'),
    field('second'),
  );
  return asUtc - Math.floor(instant / 1000) * 1000;
};

/**
 * The UTC instant (epoch ms) of a wall-clock time in an IANA `timeZone`. A zone the runtime does not
 * know (a Windows or vendor TZID) falls back to UTC rather than dropping the event; the second
 * offset lookup corrects a guess that landed on the other side of a DST change.
 */
export const zonedToUtc = (local: LocalDateTime, timeZone: string | undefined): number => {
  const naive = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second);
  if (!timeZone || timeZone === 'UTC' || timeZone === 'Etc/UTC') {
    return naive;
  }
  const first = zoneOffset(naive, timeZone);
  if (first === undefined) {
    return naive;
  }
  const guess = naive - first;
  const second = zoneOffset(guess, timeZone);
  return second === undefined || second === first ? guess : naive - second;
};

/** Parses `YYYY-MM-DDTHH:MM:SS` (JSCalendar `LocalDateTime`); undefined when malformed. */
export const parseLocalDateTime = (value: string): LocalDateTime | undefined => {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(value);
  if (!match) {
    return undefined;
  }
  const [, year, month, day, hour = '0', minute = '0', second = '0'] = match;
  return {
    year: Number(year),
    month: Number(month),
    day: Number(day),
    hour: Number(hour),
    minute: Number(minute),
    second: Number(second),
  };
};

/** An ISO-8601 duration (`P1D`, `PT1H30M`, `-PT15M`, `P2W`) split into nominal days and exact milliseconds. */
export type Duration = { readonly days: number; readonly ms: number };

/** Parses an ISO-8601 / RFC 5545 duration; undefined when malformed. */
export const parseDuration = (value: string): Duration | undefined => {
  const match = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(value.trim());
  if (!match) {
    return undefined;
  }
  const [, sign, weeks = '0', days = '0', hours = '0', minutes = '0', seconds = '0'] = match;
  const direction = sign === '-' ? -1 : 1;
  return {
    days: direction * (Number(weeks) * 7 + Number(days)),
    ms: direction * ((Number(hours) * 60 + Number(minutes)) * 60_000 + Number(seconds) * 1000),
  };
};

/** Total length of a duration in milliseconds, counting each day as 24 hours. */
export const durationMs = (duration: Duration): number => duration.days * DAY_MS + duration.ms;

/** Formats a calendar date as `YYYY-MM-DD`. */
export const formatDate = (year: number, month: number, day: number): string =>
  `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

/** Adds whole days to a `YYYY-MM-DD` date. */
export const addDaysToDate = (date: string, days: number): string => {
  const parsed = parseLocalDateTime(date);
  if (!parsed) {
    return date;
  }
  const shifted = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day) + days * DAY_MS);
  return formatDate(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
};
