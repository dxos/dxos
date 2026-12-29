//
// Copyright 2023 DXOS.org
//

import { randNumber } from '@ngneat/falso';

export type Range = { min?: number; max?: number; count?: number };

export const toRange = (range: number | Range, min = 0) => (typeof range === 'number' ? { min, max: range } : range);

export const getCount = (range?: number | Range) => (typeof range === 'number' ? range : randNumber(range));

export const multiple = <T>(fn: (i: number) => T, n: number): T[] => {
  return Array.from({ length: n }).map((_, i) => fn(i));
};

export const uniqueArray = <T>(values: T[] | (() => T), n: number): T[] => {
  if (Array.isArray(values)) {
    const results: T[] = [];
    const selection = Array.from(new Set<T>(values));
    for (let i = 0; i < n; i++) {
      if (selection.length === 0) {
        break;
      }
      results.push(selection.splice(Math.floor(Math.random() * selection.length), 1)[0]);
    }
    return results;
  } else {
    const results = new Set<T>();
    // TODO(burdon): Set timeout.
    while (results.size < n) {
      results.add(values());
    }

    return Array.from(results);
  }
};

export type UniqueOptions = {
  /** Fresh draws to try before a number is appended to a value already issued. */
  attempts?: number;
};

/**
 * Wraps a generator so it never issues the same string twice.
 * A generator with a small pool keeps working: once fresh draws run out, a counter is appended (`Acme 2`).
 */
export const unique = (generate: () => string, { attempts = 4 }: UniqueOptions = {}): (() => string) => {
  const issued = new Set<string>();
  const counters = new Map<string, number>();
  return () => {
    let value = generate();
    for (let attempt = 1; attempt < attempts && issued.has(value); attempt++) {
      value = generate();
    }
    const base = value;
    while (issued.has(value)) {
      const count = (counters.get(base) ?? 1) + 1;
      counters.set(base, count);
      value = `${base} ${count}`;
    }
    issued.add(value);
    return value;
  };
};
