//
// Copyright 2026 DXOS.org
//

import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Semaphore from 'effect/Semaphore';

import { type Database, type Feed, Filter, Obj, Query } from '@dxos/echo';
import { Message, Thread } from '@dxos/types';

/** Shown in the chat from the moment the assistant is asked until its reply takes this place. */
export const PENDING_TEXT = 'Working on it…';

/** Takes the place of the pending message when the turn fails, says nothing or never ends. */
export const FAILED_TEXT = 'Sorry, I couldn’t respond.';

/** Takes the place of the pending message when someone in the chat stops the turn. */
export const STOPPED_TEXT = 'Stopped.';

/** How often a pending message is looked at: whether its turn has come, whether it was stopped, and what to show. */
const POLL_INTERVAL = Duration.seconds(1);

/** How long a pending message has for its turn to come and to end; an older one was cut short. */
export const TURN_TIMEOUT = Duration.minutes(3);

/** Left to a reply that is still on its way from another device, or whose clock is behind. */
const GRACE = Duration.seconds(30);

/** The message that stands for a reply until {@link settle} puts the reply in its place. */
export const make = (sender: Pick<Message.Message['sender'], 'name' | 'identityDid'>): Message.Message =>
  Message.make({
    sender: { ...sender, role: 'assistant' },
    blocks: [{ _tag: 'text', text: PENDING_TEXT, pending: true }],
  });

/** By its mark rather than its text, which a reply may repeat. */
export const isPending = (message: Message.Message): boolean =>
  message.sender.role === 'assistant' && message.blocks.some((block) => block._tag === 'text' && block.pending);

/** Shows what the agent is doing in a message that still waits for its reply. */
export const setStatus = (message: Message.Message, text: string): void => {
  if (isPending(message) && Message.extractText(message) !== text) {
    Obj.update(message, (message) => {
      message.blocks = [{ _tag: 'text', text, pending: true }];
    });
  }
};

/** Puts the reply in the place of a pending message, unless it was stopped; none means that the turn failed. */
export const settle = (message: Message.Message, reply: string | undefined): void => {
  if (isPending(message)) {
    Obj.update(message, (message) => {
      message.blocks = [{ _tag: 'text', text: reply ?? FAILED_TEXT }];
    });
  }
};

/** Gives up on the reply, for everyone. The app that runs the turn sees it on the message and ends the turn. */
export const stop = (message: Message.Message): void => settle(message, STOPPED_TEXT);

/** Whether a message stands for a reply rather than being one. */
export const isPlaceholder = (message: Message.Message): boolean =>
  isPending(message) ||
  (message.sender.role === 'assistant' && [FAILED_TEXT, STOPPED_TEXT].includes(Message.extractText(message)));

/**
 * Marks the pending messages whose turn was cut short (its app closed) as failed. Returns the milliseconds until the
 * next one is due, or undefined when none is left.
 */
export const settleOverdue = (messages: readonly Message.Message[], now = Date.now()): number | undefined => {
  let next: number | undefined;
  for (const message of messages.filter(isPending)) {
    const remaining = Date.parse(message.created) + Duration.toMillis(TURN_TIMEOUT) + Duration.toMillis(GRACE) - now;
    if (remaining <= 0) {
      settle(message, undefined);
    } else {
      next = Math.min(next ?? remaining, remaining);
    }
  }
  return next;
};

export type RunOptions<E, R> = {
  db: Database.Database;
  /** Holds the pending message, and the agent's work. */
  feed: Feed.Feed;
  /** Already in the feed. */
  pending: Message.Message;
  /** Runs the turn, and calls `onStatus` with each step to show; interrupted when the turn is stopped or overdue. */
  turn: (onStatus: (status: string) => void) => Effect.Effect<string | undefined, E, R>;
};

/**
 * Runs the turn that a pending message stands for, once the earlier ones on its feed have ended, and returns its reply,
 * for the caller to {@link settle} the message with. The message shows the turn's steps meanwhile; when it is stopped,
 * the turn ends with no reply and the message is no longer pending.
 */
export const run = <E, R>({ db, feed, pending, turn }: RunOptions<E, R>) =>
  Effect.suspend(() => {
    let status: string | undefined;
    return turn((next) => {
      status = next;
    }).pipe(
      // Held until a turn that was given up on has been stopped and cleaned up after, however long that takes.
      lockFor(feed).withPermits(1),
      (turn) => Effect.andThen(awaitTurn(db, feed, pending), turn),
      (turn) =>
        Effect.raceFirst(
          turn,
          follow(db, pending, () => status),
        ),
      // From when it was made, as those who wait for it reckon.
      Effect.timeout(Math.max(0, Date.parse(pending.created) + Duration.toMillis(TURN_TIMEOUT) - Date.now())),
    );
  });

/** One per feed: turns in this app exclude each other by it, and those on other devices only by {@link awaitTurn}. */
const locks = new Map<string, Semaphore.Semaphore>();

const lockFor = (feed: Feed.Feed): Semaphore.Semaphore => {
  const lock = locks.get(feed.id) ?? Semaphore.makeUnsafe(1);
  locks.set(feed.id, lock);
  return lock;
};

/**
 * Waits until the turns asked for before `pending` have ended. Two at once would share the agent's queue on the feed,
 * where one that starts on another device discards what it finds waiting.
 */
const awaitTurn = Effect.fnUntraced(function* (db: Database.Database, feed: Feed.Feed, pending: Message.Message) {
  while (true) {
    const messages = Thread.sortMessages(yield* Effect.promise(() => db.query(Thread.messagesQuery(feed)).run()));
    const oldest = Date.now() - Duration.toMillis(TURN_TIMEOUT);
    const earlier = messages.slice(
      0,
      messages.findIndex(({ id }) => id === pending.id),
    );
    if (!earlier.some((message) => isPending(message) && Date.parse(message.created) > oldest)) {
      return;
    }
    yield* Effect.sleep(POLL_INTERVAL);
  }
});

/**
 * Keeps a pending message showing the agent's latest step, and ends when the message was stopped. At intervals, as each
 * change is stored and synced.
 */
const follow = Effect.fnUntraced(function* (
  db: Database.Database,
  pending: Message.Message,
  getStatus: () => string | undefined,
) {
  const query = Query.select(Filter.id(pending.id)).from(db, { includeFeeds: true });
  while (isPending(pending)) {
    const status = getStatus();
    if (status) {
      setStatus(pending, status);
    }
    yield* Effect.sleep(POLL_INTERVAL);
    // Brings in what other devices wrote to the message, which nothing else reads while its thread is closed.
    yield* Effect.promise(() => db.query(query).run());
  }
  return undefined;
});
