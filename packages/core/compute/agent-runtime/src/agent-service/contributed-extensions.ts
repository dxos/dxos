//
// Copyright 2026 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as Option from 'effect/Option';
import type * as Scope from 'effect/Scope';

import { type Extension } from '@dxos/assistant';
import { type Database } from '@dxos/echo';
import { log } from '@dxos/log';

/** How long a contributed extension has to answer; the turn waits for it, and it may be reading from a machine. */
const TIMEOUT = Duration.seconds(10);

/**
 * Runs a plugin's code so that a defect, a stall or its own interruption costs the session that answer alone, not the
 * turn. It runs in a fiber of its own, interrupted however the wait ends but not waited for, as code that cannot be
 * interrupted would otherwise hold the turn past the deadline.
 */
const guard = <A, R>(
  effect: Effect.Effect<A, never, R>,
  extension: string,
  step: string,
): Effect.Effect<Option.Option<A>, never, R> =>
  Effect.forkDetach(effect).pipe(
    Effect.flatMap((fiber) =>
      // Awaited and not joined, as joining would pass its interruption on to the turn.
      Fiber.await(fiber).pipe(
        Effect.timeoutOption(TIMEOUT),
        Effect.onExit(() => Effect.sync(() => fiber.interruptUnsafe())),
      ),
    ),
    Effect.map((exit) => {
      if (Option.isNone(exit)) {
        log.warn('contributed extension did not answer in time', { extension, step });
        return Option.none();
      }
      if (Exit.isFailure(exit.value)) {
        log.warn('contributed extension failed', { extension, step, error: Cause.squash(exit.value.cause) });
        return Option.none();
      }
      return Option.some(exit.value.value);
    }),
  );

/** The extensions of one session from what plugins contribute, in order; one that fails to build is left out. */
export const buildExtensions = (
  definitions: readonly Extension.Definition[],
  context: Extension.Context,
): Effect.Effect<Extension.Extension[], never, Database.Service | Scope.Scope> =>
  Effect.forEach(definitions, (definition) =>
    Effect.map(
      guard(
        Effect.suspend(() => definition.make(context)),
        definition.key,
        'make',
      ),
      (built): Extension.Extension[] => {
        const extension = Option.getOrUndefined(built);
        if (!extension) {
          return [];
        }
        const { key } = definition;
        const { restate, requestEnded, route } = extension;
        return [
          {
            ...extension,
            ...(route && {
              route: (entry) => {
                try {
                  return route.call(extension, entry);
                } catch (error) {
                  log.warn('contributed extension failed', { extension: key, step: 'route', error });
                  return undefined;
                }
              },
            }),
            ...(restate && {
              restate: (reason) =>
                Effect.map(
                  guard(
                    Effect.suspend(() => restate.call(extension, reason)),
                    key,
                    'restate',
                  ),
                  Option.getOrUndefined,
                ),
            }),
            ...(requestEnded && {
              requestEnded: Effect.map(guard(requestEnded, key, 'requestEnded'), Option.getOrUndefined),
            }),
          },
        ];
      },
    ),
  ).pipe(Effect.map((extensions) => extensions.flat()));
