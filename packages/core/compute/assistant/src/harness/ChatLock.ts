//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import { type Feed, Obj } from '@dxos/echo';
import { log } from '@dxos/log';

/**
 * Each tab of an origin revives the agent processes saved there, so one chat can have a process in several tabs. The
 * lock lets one of them at a time run the chat's queue. The browser frees it when the tab that holds it goes away, and
 * at no other time: a tab that is throttled, or whose machine sleeps, keeps it, since no lease or heartbeat runs out.
 */
const PREFIX = '@dxos/assistant/ChatLock';

/** Names a chat to the other tabs: the URI of its feed. */
export type ChatId = string;

/** The {@link ChatId} of the chat whose feed this is. */
export const idOf = (feed: Feed.Feed): ChatId => Obj.getURI(feed);

const nameOf = (chat: ChatId): string => `${PREFIX}/${chat}`;

const lockManager = (): LockManager | undefined =>
  typeof navigator !== 'undefined' && 'locks' in navigator ? navigator.locks : undefined;

/** Whether other tabs may run a chat: every page and worker of a browser has a location, and no server does. */
const mayHaveTabs = (): boolean => typeof location !== 'undefined';

/** What a process knows of the others while it runs a chat. */
export type Hold = {
  /**
   * No other process of this origin runs the chat. False where that cannot be known: a browser without locks (a page
   * served insecurely) or one that refuses them. What looks abandoned may then be alive in another tab.
   */
  readonly sole: boolean;
};

type Grant = 'granted' | 'refused' | 'unavailable';

/** Asks for the lock; `release` gives it back, or withdraws the request when it was not granted yet. */
const request = (locks: LockManager, name: string, { wait }: { readonly wait: boolean }) => {
  const grant = Deferred.makeUnsafe<Grant>();
  const withdrawn = new AbortController();
  let release = () => withdrawn.abort();
  const settled = locks
    .request(name, wait ? { signal: withdrawn.signal } : { ifAvailable: true }, (lock) => {
      if (lock === null) {
        Effect.runSync(Deferred.succeed(grant, 'refused'));
        return;
      }
      // A lock granted after its request was withdrawn has no one left to release it.
      if (withdrawn.signal.aborted) {
        return;
      }
      return new Promise<void>((resolve) => {
        release = resolve;
        Effect.runSync(Deferred.succeed(grant, 'granted'));
      });
    })
    .catch((error) => {
      if (!withdrawn.signal.aborted) {
        log.warn('chat lock unavailable', { name, error });
      }
      Effect.runSync(Deferred.succeed(grant, 'unavailable'));
    });
  return {
    granted: Deferred.await(grant),
    // Until the request settles the lock still reads as held, also to the next request of this process.
    release: Effect.promise(() => {
      release();
      return settled;
    }),
  };
};

/** Runs `use` with the answer to a {@link request}, which no interruption can leave without its release. */
const withRequest = <A, E, R>(
  locks: LockManager,
  chat: ChatId,
  options: { readonly wait: boolean },
  use: (grant: Grant) => Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R> =>
  Effect.acquireUseRelease(
    Effect.sync(() => request(locks, nameOf(chat), options)),
    (lock) => Effect.flatMap(lock.granted, use),
    (lock) => lock.release,
  );

/**
 * Runs `effect` once no other process of this origin runs `chat`, and keeps the others out until it ends. Where locks
 * are unavailable it runs at once, told by its {@link Hold} that it may not be alone.
 * `onWaited` runs first when another process had the chat, whose writes the effect must see.
 */
export const exclusive = <A, E, R, R2>(
  chat: ChatId,
  effect: (hold: Hold) => Effect.Effect<A, E, R>,
  onWaited: Effect.Effect<void, never, R2>,
): Effect.Effect<A, E, R | R2> =>
  Effect.flatMap(ifFree(chat, effect), (done) =>
    Option.isSome(done)
      ? Effect.succeed(done.value)
      : Effect.suspend(() => {
          const locks = lockManager();
          return locks === undefined
            ? effect({ sole: false })
            : withRequest(locks, chat, { wait: true }, (grant) =>
                Effect.andThen(onWaited, effect({ sole: grant === 'granted' })),
              );
        }),
  );

/** Runs `effect` as {@link exclusive} does, or not at all (`None`) when another process runs `chat` now. */
export const ifFree = <A, E, R>(
  chat: ChatId,
  effect: (hold: Hold) => Effect.Effect<A, E, R>,
): Effect.Effect<Option.Option<A>, E, R> =>
  Effect.suspend(() => {
    const locks = lockManager();
    return locks === undefined
      ? Effect.asSome(effect({ sole: !mayHaveTabs() }))
      : withRequest(locks, chat, { wait: false }, (grant) =>
          grant === 'refused' ? Effect.succeedNone : Effect.asSome(effect({ sole: grant === 'granted' })),
        );
  });
