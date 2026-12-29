//
// Copyright 2026 DXOS.org
//

/** Minutes after a message arrives at which each thing happens to it. The demo's own time, so every run is dated alike. */
export const MINUTES = {
  planned: 1,
  started: 2,
  /** How long each step of a plan takes. */
  step: 6,
  /** How long after the question, or after the newest message if that is later, the operator answers. */
  answer: 15,
} as const;

export const plusMinutes = (date: string, minutes: number): string =>
  new Date(Date.parse(date) + minutes * 60_000).toISOString();

export const latest = (...dates: readonly (string | undefined)[]): string =>
  dates.reduce<string>((last, date) => (date !== undefined && date > last ? date : last), '');
