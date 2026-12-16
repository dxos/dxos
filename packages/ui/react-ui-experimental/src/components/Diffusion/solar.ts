//
// Copyright 2026 DXOS.org
//

const DEGREES = Math.PI / 180;
const TURN = Math.PI * 2;

/** Tilt of Earth's axis to the plane of its orbit, in radians. */
export const OBLIQUITY = 23.44 * DEGREES;

/** Days from the J2000.0 epoch (2000-01-01 12:00), taking UTC for terrestrial time: the minute between them is invisible here. */
const daysSinceJ2000 = (time: number) => time / 86_400_000 - 10_957.5;

export type SolarPosition = {
  /** Where Earth's orbit has carried the sun in Earth's sky, in radians of ecliptic longitude: 0 at the March equinox. */
  longitude: number;
  /** Greenwich mean sidereal time, in radians: how far the prime meridian has turned from the March equinox direction. */
  sidereal: number;
};

/**
 * The sun's place along Earth's orbit and Earth's turn about its axis at `time` (ms since the Unix epoch), from the
 * Astronomical Almanac's low-precision formulae, good to about 0.01° for a century either side of 2000.
 */
export const solarPosition = (time: number): SolarPosition => {
  const days = daysSinceJ2000(time);
  const meanLongitude = 280.46 + 0.9856474 * days;
  const anomaly = (357.528 + 0.9856003 * days) * DEGREES;
  const longitude = (meanLongitude + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * DEGREES;
  const sidereal = (280.46061837 + 360.98564736629 * days) * DEGREES;
  return { longitude: modulo(longitude, TURN), sidereal: modulo(sidereal, TURN) };
};

/** The point on Earth with the sun directly overhead at `time`, in degrees (east and north positive). */
export const subsolarPoint = (time: number): { lat: number; lon: number } => {
  const { longitude, sidereal } = solarPosition(time);
  const declination = Math.asin(Math.sin(OBLIQUITY) * Math.sin(longitude));
  const ascension = Math.atan2(Math.cos(OBLIQUITY) * Math.sin(longitude), Math.cos(longitude));
  return { lat: declination / DEGREES, lon: modulo((ascension - sidereal) / DEGREES + 180, 360) - 180 };
};

/** The wall-clock fields of `time` in `timeZone`. */
const zonedFields = (time: number, timeZone: string) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(time);
  const field = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  return {
    year: field('year'),
    month: field('month'),
    day: field('day'),
    hour: field('hour'),
    minute: field('minute'),
    second: field('second'),
  };
};

/** How far `timeZone`'s wall clock is ahead of UTC at `time`, in ms. */
const zoneOffset = (time: number, timeZone: string) => {
  const { year, month, day, hour, minute, second } = zonedFields(time, timeZone);
  return Date.UTC(year, month - 1, day, hour, minute, second) - Math.floor(time / 1000) * 1000;
};

/**
 * The instant (ms since the Unix epoch) at which `timeZone`'s wall clock reads `date` (YYYY-MM-DD) and `clock` (HH:MM);
 * NaN when either does not parse, names a day or time that does not exist (February 30, 25:00), or falls in the hour a
 * daylight-saving change skips.
 */
export const zonedTime = (date: string, clock: string, timeZone: string): number => {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const time = /^(\d{1,2}):(\d{2})$/.exec(clock);
  if (!day || !time) {
    return Number.NaN;
  }
  const [year, month, dayOfMonth, hour, minute] = [...day.slice(1), ...time.slice(1)].map(Number);
  if (hour > 23 || minute > 59) {
    return Number.NaN;
  }
  const wall = Date.UTC(year, month - 1, dayOfMonth, hour, minute);
  try {
    // The offset is read again at the first guess, since a daylight-saving change between the two moves it.
    const guess = wall - zoneOffset(wall, timeZone);
    const result = wall - zoneOffset(guess, timeZone);
    // Date.UTC rolls an impossible day over into the next month, and a skipped hour lands an hour off, so the answer
    // counts only if the zone's clock reads back exactly what was asked for.
    const read = zonedFields(result, timeZone);
    const exact =
      read.year === year &&
      read.month === month &&
      read.day === dayOfMonth &&
      read.hour === hour &&
      read.minute === minute;
    return exact ? result : Number.NaN;
  } catch {
    return Number.NaN;
  }
};

/** `time` as `timeZone`'s wall-clock date (YYYY-MM-DD) and clock (HH:MM), the inverse of `zonedTime`. */
export const formatZoned = (time: number, timeZone: string): { date: string; clock: string } => {
  const { year, month, day, hour, minute } = zonedFields(time, timeZone);
  const pad = (value: number) => String(value).padStart(2, '0');
  return { date: `${year}-${pad(month)}-${pad(day)}`, clock: `${pad(hour)}:${pad(minute)}` };
};

const modulo = (value: number, divisor: number) => ((value % divisor) + divisor) % divisor;
