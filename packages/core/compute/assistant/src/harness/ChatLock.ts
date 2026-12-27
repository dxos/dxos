//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Queue from 'effect/Queue';
import * as Schema from 'effect/Schema';
import type * as Scope from 'effect/Scope';

import { type Feed, Obj } from '@dxos/echo';

/**
 * Each tab of an origin revives the agent processes saved there, so one chat can have a process in several tabs. The
 * lock lets one of them at a time run the chat's queue. The browser frees it when the tab that holds it goes away.
 */
const PREFIX = '@dxos/assistant/ChatLock';

/** Names a chat to the other tabs: the URI of its feed, which its process also has as its conversation. */
export type ChatId = string;

export const idOf = (feed: Feed.Feed): ChatId => Obj.getURI(feed);

const nameOf = (chat: ChatId): string => `${PREFIX}/${chat}`;

/** Absent in a host with no tabs (a Durable Object), where a chat has one process, and on a page served insecurely. */
const lockManager = (): LockManager | undefined =>
  typeof navigator !== 'undefined' && 'locks' in navigator ? navigator.locks : undefined;

type Grant = 'granted' | 'refused';

/** Asks for the lock; `release` gives it back, or withdraws the request when it was not granted yet. */
const request = (locks: LockManager, name: string, { wait }: { readonly wait: boolean }) => {
  const grant = Deferred.makeUnsafe<Grant>();
  const withdrawn = new AbortController();
  let release = () => withdrawn.abort();
  locks
    .request(name, wait ? { signal: withdrawn.signal } : { ifAvailable: true }, (lock) => {
      if (lock === null) {
        Effect.runSync(Deferred.succeed(grant, 'refused'));
        return;
      }
      return new Promise<void>((resolve) => {
        release = resolve;
        Effect.runSync(Deferred.succeed(grant, 'granted'));
      });
    })
    .catch((error) => Effect.runSync(Deferred.die(grant, error)));
  return { granted: Deferred.await(grant), release: Effect.sync(() => release()) };
};

/**
 * Runs `effect` once no other process of this origin runs `chat`, and keeps the others out until it ends.
 * `onWaited` runs first when another process had the chat, whose writes the effect must see.
 */
export const exclusive = <A, E, R, R2>(
  chat: ChatId,
  effect: Effect.Effect<A, E, R>,
  onWaited: Effect.Effect<void, never, R2>,
): Effect.Effect<A, E, R | R2> =>
  Effect.flatMap(ifFree(chat, effect), (done) =>
    Option.isSome(done)
      ? Effect.succeed(done.value)
      : Effect.suspend(() => {
          const locks = lockManager();
          if (locks === undefined) {
            return effect;
          }
          const lock = request(locks, nameOf(chat), { wait: true });
          return lock.granted.pipe(Effect.andThen(onWaited), Effect.andThen(effect), Effect.ensuring(lock.release));
        }),
  );

/** Runs `effect` as {@link exclusive} does, or not at all (`None`) when another process runs `chat` now. */
export const ifFree = <A, E, R>(chat: ChatId, effect: Effect.Effect<A, E, R>): Effect.Effect<Option.Option<A>, E, R> =>
  Effect.suspend(() => {
    const locks = lockManager();
    if (locks === undefined) {
      return Effect.asSome(effect);
    }
    const lock = request(locks, nameOf(chat), { wait: false });
    return lock.granted.pipe(
      Effect.flatMap((grant) => (grant === 'granted' ? Effect.asSome(effect) : Effect.succeedNone)),
      Effect.ensuring(lock.release),
    );
  });

/** Waits until no process runs `chat`, whether the one that did has finished or its tab has gone. */
export const whenFree = (chat: ChatId): Effect.Effect<void> => exclusive(chat, Effect.void, Effect.void);

/** What one process of an origin tells the others about a chat. */
export type Announcement = {
  /** `begin`: work on the chat begins here. `stop`: a person stopped the process `pid` that the chat had here. */
  readonly event: 'begin' | 'stop';
  readonly chat: ChatId;
  readonly pid?: string;
};

export type Announcements = {
  readonly announce: (announcement: Announcement) => Effect.Effect<void>;
  /** The next announcement of another process; never one made here. */
  readonly next: Effect.Effect<Announcement>;
};

const isAnnouncement = Schema.is(
  Schema.Struct({
    event: Schema.Literals(['begin', 'stop']),
    chat: Schema.String,
    pid: Schema.optional(Schema.String),
  }),
);

/**
 * Joins the announcements until the scope closes; in a host with no tabs none ever comes. They only prompt the others to
 * look: the lock and the feed decide who does what, so one that is lost or late costs no correctness.
 */
export const announcements: Effect.Effect<Announcements, never, Scope.Scope> = Effect.gen(function* () {
  if (typeof BroadcastChannel === 'undefined' || lockManager() === undefined) {
    return { announce: () => Effect.void, next: Effect.never };
  }
  const heard = yield* Queue.unbounded<Announcement>();
  const channel = yield* Effect.acquireRelease(
    Effect.sync(() => new BroadcastChannel(PREFIX)),
    (channel) => Effect.sync(() => channel.close()),
  );
  channel.onmessage = ({ data }: MessageEvent<unknown>) => {
    if (isAnnouncement(data)) {
      Queue.offerUnsafe(heard, data);
    }
  };
  return {
    announce: (announcement) => Effect.sync(() => channel.postMessage(announcement)),
    next: Queue.take(heard),
  };
});
