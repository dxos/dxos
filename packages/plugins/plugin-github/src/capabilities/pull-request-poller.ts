//
// Copyright 2026 DXOS.org
//

import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Schedule from 'effect/Schedule';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as ReadOnly from '@dxos/app-toolkit/ReadOnly';
import { Database } from '@dxos/echo';
import { log } from '@dxos/log';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { type Space, SpaceState } from '@dxos/react-client/echo';

import { GitHubOperation } from '#types';

import { REFRESH_INTERVAL_MS, queryUnpolledPullRequests } from '../operations/refresh.ts';
import { claimPoll, releasePoll } from './poll-claim.ts';
import { canWriteSpace, writeContext } from './writable.ts';

/** Delay before the first client-side refresh after a space opens, so startup work settles first. */
const INITIAL_REFRESH_DELAY_MS = 10_000;

/**
 * Periodically runs `RefreshPullRequests` in open spaces while the app is running, so unbound pull
 * requests stay current in local sessions where remote timer triggers are not executed. The tabs of one
 * browser share the work, and a tab that comes back into view catches up at once.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    if (yield* ReadOnly.current) {
      return [];
    }

    const capabilities = yield* Capability.Service;
    const client = yield* ClientCapabilities.Client;
    const invoker = yield* Capabilities.OperationInvoker;
    const started = new Map<string, Fiber.Fiber<void, never>>();

    const pollOnce = (space: Space) =>
      Effect.gen(function* () {
        if (document.visibilityState === 'hidden') {
          return;
        }
        if (!canWriteSpace(writeContext(capabilities), space.id)) {
          return;
        }
        const unpolled = yield* queryUnpolledPullRequests().pipe(Effect.provide(Database.layer(space.db)));
        if (unpolled.length === 0 || !claimPoll(localStorage, space.id, Date.now())) {
          return;
        }
        yield* invoker.invoke(GitHubOperation.RefreshPullRequests, {}, { spaceId: space.id }).pipe(
          Effect.catch((error) =>
            Effect.sync(() => {
              releasePoll(localStorage, space.id);
              log.info('periodic pull request refresh skipped', { spaceId: space.id, error });
            }),
          ),
        );
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.sync(() => log.warn('pull request poll failed', { spaceId: space.id, cause })),
        ),
      );

    const watchSpace = (space: Space) =>
      Effect.sleep(Duration.millis(INITIAL_REFRESH_DELAY_MS)).pipe(
        Effect.andThen(Effect.repeat(pollOnce(space), Schedule.spaced(Duration.millis(REFRESH_INTERVAL_MS)))),
        Effect.asVoid,
      );

    const syncSpaces = (spaces: Space[]) => {
      const readyIds = new Set<string>();
      for (const space of spaces) {
        if (space.state.get() === SpaceState.SPACE_READY) {
          readyIds.add(space.id);
          if (!started.has(space.id)) {
            started.set(space.id, Effect.runFork(watchSpace(space)));
          }
        }
      }
      for (const [spaceId, fiber] of started) {
        if (!readyIds.has(spaceId)) {
          started.delete(spaceId);
          Effect.runFork(Fiber.interrupt(fiber));
        }
      }
    };

    const subscription = client.spaces.subscribe(syncSpaces);
    syncSpaces(client.spaces.get());

    const catchUp = () => {
      if (document.visibilityState === 'visible') {
        client.spaces
          .get()
          .filter((space) => started.has(space.id))
          .forEach((space) => Effect.runFork(pollOnce(space)));
      }
    };
    document.addEventListener('visibilitychange', catchUp);

    yield* Effect.addFinalizer(() =>
      Effect.gen(function* () {
        document.removeEventListener('visibilitychange', catchUp);
        subscription.unsubscribe();
        yield* Effect.forEach(started.values(), (fiber) => Fiber.interrupt(fiber), { discard: true });
        started.clear();
      }),
    );

    return [];
  }),
);
