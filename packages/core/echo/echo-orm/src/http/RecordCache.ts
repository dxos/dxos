//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

/** How long a record the service gave stands in for a read of it by its key. */
export const DEFAULT_TTL_MS = 30_000;

/** The most records kept, past which the oldest go first. */
const MAX_RECORDS = 2_000;

type Entry = { record: Record<string, unknown>; at: number };

/**
 * The records a service gave a moment ago, so that a row a list just held is not asked for again by its key. A
 * record is kept under the collection and the fields it was read with, as a service gives the fields it is asked for.
 */
export type RecordCache = {
  get(scope: string, key: string, now: number): Record<string, unknown> | undefined;
  set(scope: string, key: string, record: Record<string, unknown>, now: number): void;
};

/** Where a record is kept: its collection and the fields it holds. */
export const scopeOf = (collection: string, select: readonly string[]): string =>
  JSON.stringify([collection, [...select].sort()]);

/** A cache that forgets a record after `ttl` milliseconds; with a `ttl` of 0 it keeps none. */
export const make = (ttl: number = DEFAULT_TTL_MS): RecordCache => {
  const entries = new Map<string, Entry>();
  const nameOf = (scope: string, key: string): string => JSON.stringify([scope, key]);
  return {
    get: (scope, key, now) => {
      const name = nameOf(scope, key);
      const entry = entries.get(name);
      if (entry && now - entry.at >= ttl) {
        entries.delete(name);
        return undefined;
      }
      return entry?.record;
    },
    set: (scope, key, record, now) => {
      if (ttl <= 0) {
        return;
      }
      const name = nameOf(scope, key);
      // Set again at the end, so that the first entry is always the oldest.
      entries.delete(name);
      entries.set(name, { record, at: now });
      for (const oldest of entries.keys()) {
        if (entries.size <= MAX_RECORDS) {
          break;
        }
        entries.delete(oldest);
      }
    },
  };
};
