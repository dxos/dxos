//
// Copyright 2026 DXOS.org
//

import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Option from 'effect/Option';
import type * as Scope from 'effect/Scope';

import { type Extension } from '@dxos/assistant';
import { type Database } from '@dxos/echo';
import { log } from '@dxos/log';

/** How long a contributed extension has to answer; the turn waits for it, and it may be reading from a machine. */
const TIMEOUT = Duration.seconds(10);

/**
 * Runs a plugin's code so that a defect or a stall costs the session that answer alone, not the turn. It runs in a fiber
 * of its own, interrupted however the wait ends but not waited for, as code that cannot be interrupted would otherwise
 * hold the turn past the deadline.
 */
const guard = <A, R>(
  effect: Effect.Effect<A, never, R>,
  extension: string,
  step: string,
): Effect.Effect<Option.Option<A>, never, R> =>
  Effect.forkDetach(effect).pipe(
    Effect.flatMap((fiber) =>
      Fiber.join(fiber).pipe(
        Effect.timeoutOption(TIMEOUT),
        Effect.onExit(() => Effect.sync(() => fiber.interruptUnsafe())),
      ),
    ),
    Effect.tap((answer) =>
      Option.isNone(answer)
        ? Effect.sync(() => log.warn('contributed extension did not answer in time', { extension, step }))
        : Effect.void,
    ),
    Effect.catchDefect((error) =>
      Effect.sync(() => {
        log.warn('contributed extension failed', { extension, step, error });
        return Option.none<A>();
      }),
    ),
  );

/** The extensions of one session from what plugins contribute, in order; one that fails to build is left out. */
export const buildExtensions = (
  definitions: readonly Extension.Definition[],
  context: Extension.Context,
): Effect.Effect<Extension.Extension[], never, Database.Service | Scope.Scope> =>
  Effect.forEach(definitions, ({ key, make }) =>
    Effect.map(
      guard(
        Effect.suspend(() => make(context)),
        key,
        'make',
      ),
      (built): Extension.Extension[] => {
        const extension = Option.getOrUndefined(built);
        if (!extension) {
          return [];
        }
        const { restate, requestEnded, route } = extension;
        return [
          {
            ...extension,
            ...(route && {
              route: (entry) => {
                try {
                  return route(entry);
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
                    Effect.suspend(() => restate(reason)),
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
