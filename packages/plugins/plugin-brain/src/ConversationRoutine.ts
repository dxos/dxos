//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import * as Agent from '@dxos/compute/Agent';
import * as Routine from '@dxos/compute/Routine';
import * as Trigger from '@dxos/compute/Trigger';
import { Annotation, Database, Feed, Filter, Obj, Query, Ref } from '@dxos/echo';
import { type Conversation, Profile } from '@dxos/pipeline-conversation';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as Wire from '@dxos/plugin-routine/Wire';
import { Channel, Message, Thread } from '@dxos/types';

import { BrainOperation } from '#types';

/** The foreign-key source of a conversation's fact extraction routine; its id is the object that owns the messages. */
export const ROUTINE_KEY_SOURCE = 'org.dxos.plugin.brain.conversation';

export const ROUTINE_NAME = 'Extract facts';

/** An object whose messages can be read for facts. */
export type Subject = Channel.Channel | Thread.Thread | Mailbox.Mailbox;

export const isSubject = (value: unknown): value is Subject =>
  Channel.instanceOf(value) || Obj.instanceOf(Thread.Thread, value) || Mailbox.instanceOf(value);

/** A chat between people, as opposed to a mailbox. */
export const isChat = (value: unknown): value is Exclude<Subject, Mailbox.Mailbox> =>
  isSubject(value) && !Mailbox.instanceOf(value);

export const profileOf = (subject: Subject): Profile.Profile =>
  Mailbox.instanceOf(subject) ? Profile.email : Profile.chat;

export const routineKey = (subject: Subject): Wire.RoutineKey => ({ source: ROUTINE_KEY_SOURCE, id: subject.id });

/** The subject with the feed of its messages; undefined for a channel whose messages are kept elsewhere. */
export const load = Effect.fnUntraced(function* (subject: Subject) {
  if (!Channel.instanceOf(subject)) {
    return { subject, feed: yield* Database.load(subject.feed) } satisfies Conversation;
  }
  yield* Database.load(subject.backend.config);
  const feed = Channel.getFeed(subject);
  return feed && ({ subject, feed } satisfies Conversation);
});

export type MakeOptions = {
  /** ISO time of the first message to read; earlier ones are never read, since nobody had agreed to it then. */
  readonly since: string;
  /** Whether EDGE runs it, once for everyone. Otherwise this client does, which suits one device with no EDGE. */
  readonly remote: boolean;
  /** The feed's end, where EDGE starts; without it every message already there wakes the routine first. */
  readonly cursor?: Feed.Cursor;
};

const specOf = (feed: Feed.Feed, { since, remote }: Pick<MakeOptions, 'since' | 'remote'>) =>
  // A feed trigger wakes only on EDGE; a subscription runs here, once for every message it selects, but not for an edit.
  remote
    ? Trigger.specFeed(feed, { batchSize: Trigger.MAX_FEED_BATCH_SIZE })
    : Trigger.specSubscription(Query.select(Filter.type(Message.Message, { created: Filter.gte(since) })).from(feed));

/** Items read back from a feed's end to find one EDGE has given a position, past those not yet synced. */
const END_WINDOW = 100;

const endOf = Effect.fnUntraced(function* (feed: Feed.Feed) {
  const items = yield* Feed.walk(feed, Filter.everything(), { branch: 'all', order: 'desc', limit: END_WINDOW }).run;
  const [last] = items
    .filter((item) => Feed.getCursor(item) !== undefined)
    .sort((left, right) => Feed.getPosition(right) - Feed.getPosition(left));
  return last && Feed.getCursor(last);
});

/** A routine that reads a conversation's messages for facts as they arrive. */
export const make = (
  { subject, feed }: { subject: Subject; feed: Feed.Feed },
  { since, remote, cursor }: MakeOptions,
) => {
  const trigger = Trigger.make({
    enabled: true,
    remote,
    spec: specOf(feed, { since, remote }),
    input: { subject: Ref.make(subject), since },
    // Two runs at once would read the same messages.
    concurrency: 1,
  });
  const routine = Wire.makeRoutine({
    name: ROUTINE_NAME,
    description: "Extracts facts from new messages into the space's memory.",
    spec: { kind: 'runnable', runnable: Ref.fromURI(BrainOperation.AnalyzeConversation.meta.key) },
    trigger,
  });
  Obj.update(trigger, (trigger) => {
    trigger.input = { ...trigger.input, routine: Ref.make(routine) };
    if (cursor !== undefined) {
      Annotation.set(trigger, Feed.CursorAnnotation, cursor);
    }
  });
  return routine;
};

/** The conversation's routine, the oldest if more than one was made. */
export const find = Effect.fnUntraced(function* (subject: Subject) {
  return (yield* Wire.findRoutines(routineKey(subject))).at(0);
});

/** Whether the conversation's new messages are being read. */
export const isEnabled = Effect.fnUntraced(function* (subject: Subject) {
  const routine = yield* find(subject);
  const triggers = yield* Effect.forEach(routine?.triggers ?? [], (ref) =>
    // A trigger deleted on its own leaves its reference behind.
    Database.load(ref).pipe(Effect.orElseSucceed(() => undefined)),
  );
  return triggers.some((trigger) => trigger?.enabled);
});

/**
 * Whether an assistant session that is given the conversation may look facts up. A session on a chat's feed answers in
 * that chat, whose own routine decides; a chat that a message there links to has no say.
 */
export const isEnabledFor = Effect.fnUntraced(function* (subject: Subject, session: Agent.Session) {
  const host = Agent.getCompanionSubject(session);
  if (Obj.instanceOf(Feed.Feed, host)) {
    const conversation = yield* load(subject).pipe(Effect.orElseSucceed(() => undefined));
    if (conversation?.feed.id !== host.id) {
      return false;
    }
  }
  return yield* isEnabled(subject);
});

/** Whether `routine` is one that another, older routine for the same conversation replaces. */
export const isDuplicate = Effect.fnUntraced(function* (subject: Subject, routine: Routine.Routine) {
  const [, ...duplicates] = yield* Wire.findRoutines(routineKey(subject));
  return duplicates.some(({ id }) => id === routine.id);
});

/** Starts reading the conversation, from now: messages sent while it was off stay unread. */
export const enable = Effect.fnUntraced(function* (subject: Subject, { remote }: Pick<MakeOptions, 'remote'>) {
  const conversation = yield* load(subject);
  if (!conversation) {
    return undefined;
  }
  // Read before the time, so a message sent in between is after the cursor or, if not, found by the next run.
  const cursor = remote ? yield* endOf(conversation.feed) : undefined;
  const since = new Date().toISOString();
  const { routine, created } = yield* Wire.ensureRoutine({
    key: routineKey(subject),
    make: () => Effect.sync(() => make(conversation, { since, remote, cursor })),
  });
  if (!created) {
    for (const trigger of yield* Effect.forEach(routine.triggers, (ref) => Database.load(ref))) {
      if (!trigger.enabled) {
        Obj.update(trigger, (trigger) => {
          trigger.input = { ...trigger.input, since };
          trigger.remote = remote;
          Obj.setValue(trigger, ['spec'], specOf(conversation.feed, { since, remote }));
          if (cursor !== undefined) {
            Annotation.set(trigger, Feed.CursorAnnotation, cursor);
          }
        });
      }
    }
    yield* Wire.setRoutineEnabled(routine, true);
  }
  return routine;
});

/** Stops reading the conversation; the facts already extracted stay. */
export const disable = Effect.fnUntraced(function* (subject: Subject) {
  yield* Effect.forEach(
    yield* Wire.findRoutines(routineKey(subject)),
    (routine) => Wire.setRoutineEnabled(routine, false),
    { discard: true },
  );
});
