//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { formatZoned, subsolarPoint, zonedTime } from './solar.ts';

describe('solar', () => {
  test('the sun stands over the Tropic of Cancer at the June solstice', ({ expect }) => {
    const { lat } = subsolarPoint(Date.UTC(2024, 5, 20, 20, 51));
    expect(lat).toBeCloseTo(23.44, 1);
  });

  test('the sun crosses the equator at the March equinox', ({ expect }) => {
    const { lat } = subsolarPoint(Date.UTC(2024, 2, 20, 3, 6));
    expect(Math.abs(lat)).toBeLessThan(0.05);
  });

  test('noon at Greenwich is offset only by the equation of time', ({ expect }) => {
    // In early November the sun runs about 16 minutes fast, so at 12:00 UTC it is already 4° west of Greenwich.
    const { lon } = subsolarPoint(Date.UTC(2024, 10, 3, 12));
    expect(lon).toBeCloseTo(-4.1, 0);
  });

  test('wall-clock time converts to UTC across daylight saving', ({ expect }) => {
    expect(zonedTime('2026-07-01', '12:00', 'America/New_York')).toBe(Date.UTC(2026, 6, 1, 16));
    expect(zonedTime('2026-12-13', '12:00', 'America/New_York')).toBe(Date.UTC(2026, 11, 13, 17));
    expect(zonedTime('2026-12-13', '18:30', 'Asia/Kolkata')).toBe(Date.UTC(2026, 11, 13, 13));
  });

  test('formatZoned inverts zonedTime', ({ expect }) => {
    const time = zonedTime('2026-03-29', '07:45', 'Europe/London');
    expect(formatZoned(time, 'Europe/London')).toEqual({ date: '2026-03-29', clock: '07:45' });
  });

  test('bad input is NaN', () => {
    expect(zonedTime('soon', '12:00', 'UTC')).toBeNaN();
    expect(zonedTime('2026-01-01', '12:00', 'Not/AZone')).toBeNaN();
    expect(zonedTime('2026-01-01', '17:', 'UTC')).toBeNaN();
    expect(zonedTime('2026-01-01', '25:00', 'UTC')).toBeNaN();
    expect(zonedTime('2026-02-30', '12:00', 'UTC')).toBeNaN();
  });

  test('a time skipped by daylight saving is NaN, and the hours either side are not', ({ expect }) => {
    expect(zonedTime('2026-03-08', '02:30', 'America/New_York')).toBeNaN();
    expect(zonedTime('2026-03-08', '01:30', 'America/New_York')).toBe(Date.UTC(2026, 2, 8, 6, 30));
    expect(zonedTime('2026-03-08', '03:30', 'America/New_York')).toBe(Date.UTC(2026, 2, 8, 7, 30));
  });
});
