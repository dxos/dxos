//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { DeskError } from './errors.ts';

const INTERVAL = 50;
const ATTEMPTS = 600;

/**
 * Reads until there is a value, for what another client writes: replication has no single event that says it is done.
 * Fails after 30 seconds, so a missing object is an error and not a hang.
 */
export const until = <T, E, R>(
  message: string,
  read: Effect.Effect<T | undefined, E, R>,
): Effect.Effect<T, E | DeskError, R> =>
  Effect.gen(function* () {
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const value = yield* read;
      if (value !== undefined) {
        return value;
      }
      yield* Effect.sleep(INTERVAL);
    }
    return yield* Effect.fail(new DeskError({ message }));
  });
