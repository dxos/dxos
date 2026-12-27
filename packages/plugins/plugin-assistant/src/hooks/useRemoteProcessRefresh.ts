//
// Copyright 2026 DXOS.org
//

import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Schedule from 'effect/Schedule';
import { useEffect } from 'react';

import type * as Process from '@dxos/compute/Process';
import { type SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';

/** How often a shown space's processes on EDGE are re-read. */
const REFRESH_INTERVAL = Duration.seconds(10);

/**
 * Keeps the process tree current with the space's processes on EDGE while the space is shown. The tree learns of a
 * remote process only when its space is listed, and a process another service started (calls-service's meeting
 * listener) is listed by nothing else.
 */
export const useRemoteProcessRefresh = (
  manager: Process.Manager | undefined,
  space: SpaceId,
  interval: Duration.Duration = REFRESH_INTERVAL,
): void => {
  useEffect(() => {
    if (!manager) {
      return;
    }
    const fiber = manager.list({ space }).pipe(
      Effect.catchCause((cause) => Effect.sync(() => log.warn('failed to list remote processes', { space, cause }))),
      Effect.repeat(Schedule.spaced(interval)),
      Effect.runFork,
    );
    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };
  }, [manager, space, interval]);
};
