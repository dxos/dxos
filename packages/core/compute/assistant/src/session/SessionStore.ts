//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Reducer from '@dxos/compute/Reducer';
import * as Trajectory from '@dxos/compute/Trajectory';
import { type Database, type Feed, Obj } from '@dxos/echo';
import { Message } from '@dxos/types';

import * as Alarm from './Alarm.ts';
import * as Legacy from './Legacy.ts';
import * as Origins from './Origins.ts';
import * as TrajectoryStore from './TrajectoryStore.ts';

/**
 * The pending (queued, un-acked) portion of a session's feed state.
 */
export interface PendingState {
  /** Input messages owed a reply: those whose turn died mid-way, then the queue in feed order. */
  pendingMessages: Message.Message[];
  /** Alarms that have neither fired nor been cancelled, earliest `wakeAt` first. */
  pendingAlarms: Alarm.Alarm[];
  /**
   * Prompts of open turns left out of `pendingMessages`, as the record of what this device began could not be read
   * (see `Origins`): they may be owed a reply, which a later read tells.
   */
  unread: Trajectory.EventId[];
}

/** What of a chat's pending prompts is this device's. */
export interface OwnPending {
  own: Message.Message[];
  /** Prompts, queued or of open turns, that may be this device's, as the record that tells could not be read. */
  unread: Trajectory.EventId[];
}

/**
 * The session state reconstructed from the feed for the next turn.
 */
export interface SessionState extends PendingState {
  /** The conversation as the model should see it (queued messages excluded, a fork's origin included). */
  history: Message.Message[];
}

export type SetAlarmProps = Alarm.MakeProps;

/**
 * The agent process's view of a session feed: the input queue, pending alarms and history, all folded from the
 * feed's trajectory events (legacy records converted on read) and written back as events.
 *
 * A queued message leaves the queue when the turn it drives consumes it (`promptConsume`), which is also where it
 * enters the conversation, so the queue entry and the turn's prompt are one record rather than two.
 */
export class SessionStore {
  /**
   * Reconstructs {@link PendingState} from the cached session and thread reductions.
   */
  loadPending(
    feed: Feed.Feed,
    {
      interrupted: withInterrupted = true,
    }: {
      /** Whether a prompt whose turn is still open counts; not so for a reader that cannot tell a dead turn from a live one. */
      interrupted?: boolean;
    } = {},
  ): Effect.Effect<PendingState, never, Database.Service> {
    return Effect.gen(function* () {
      const { state: session } = yield* TrajectoryStore.load(feed, Reducer.session);
      const { state: thread } = yield* TrajectoryStore.load(feed, Reducer.thread);
      const queued = new Map(thread.items.map((item) => [item.id, item]));
      // A message whose turn never ended (its process died mid-turn) is owed a reply, so it stays pending.
      // One another device began is that device's to answer.
      const origins = yield* Origins.locate(feed, withInterrupted ? session.turns : []);
      const promptsOf = (turns: readonly Trajectory.ThreadId[]) =>
        thread.items.filter(
          (item) => item.status === 'consumed' && item.thread !== undefined && turns.includes(item.thread),
        );
      const interrupted = promptsOf(session.turns.filter((turn) => !Origins.mayBeElsewhere(origins, turn)));
      const unread = promptsOf(session.turns.filter((turn) => origins.unread.has(turn))).map(({ id }) => id);
      const pendingMessages = [
        ...(withInterrupted ? interrupted.map(toQueuedMessage) : []),
        ...session.queue.flatMap((id) => {
          const item = queued.get(id);
          return item ? [toQueuedMessage(item)] : [];
        }),
      ];
      const pendingAlarms = session.alarms
        .map((alarm) =>
          Obj.make(Alarm.Alarm, { id: alarm.id, wakeAt: alarm.wakeAt, message: alarm.message, created: '' }),
        )
        .sort((left, right) => left.wakeAt - right.wakeAt);
      return { pendingMessages, pendingAlarms, unread };
    });
  }

  /** What of {@link loadPending} this device may withdraw, as another one still runs what it queued itself. */
  loadOwn(feed: Feed.Feed): Effect.Effect<OwnPending, never, Database.Service> {
    return Effect.gen({ self: this }, function* () {
      const { pendingMessages, unread } = yield* this.loadPending(feed);
      const { state: session } = yield* TrajectoryStore.load(feed, Reducer.session);
      const origins = yield* Origins.locate(feed, session.queue);
      return {
        own: pendingMessages.filter(({ id }) => !Origins.mayBeElsewhere(origins, id)),
        unread: [...unread, ...session.queue.filter((id) => origins.unread.has(id))],
      };
    });
  }

  /**
   * The prompts waiting on the main thread in queue order: unlike {@link loadPending}, none a turn has consumed (a
   * running turn's own prompt, or one an interrupted turn still owes a reply to), so each is free to be taken up.
   */
  loadQueued(feed: Feed.Feed): Effect.Effect<Message.Message[], never, Database.Service> {
    return Effect.gen(function* () {
      const { state: session } = yield* TrajectoryStore.load(feed, Reducer.session);
      const { state: thread } = yield* TrajectoryStore.load(feed, Reducer.thread);
      const queued = new Map(
        thread.items
          .filter((item) => item.status === 'queued' && item.thread === undefined)
          .map((item) => [item.id, item]),
      );
      return session.queue.flatMap((id) => {
        const item = queued.get(id);
        return item ? [toQueuedMessage(item)] : [];
      });
    });
  }

  /**
   * Reconstructs {@link SessionState}: {@link loadPending} plus the conversation history.
   */
  loadState(feed: Feed.Feed): Effect.Effect<SessionState, never, Database.Service> {
    return Effect.gen({ self: this }, function* () {
      const pending = yield* this.loadPending(feed);
      const history = yield* TrajectoryStore.history(feed);
      return { history, ...pending };
    });
  }

  /**
   * Appends `message` to the feed as queued input: a user message waits until a turn consumes it.
   */
  enqueueMessage(
    feed: Feed.Feed,
    message: Message.Message,
    /** The fork the message is queued in; main when absent. */
    thread?: Trajectory.ThreadId,
  ): Effect.Effect<Message.Message, never, Database.Service> {
    const queue = TrajectoryStore.append(feed, [
      Trajectory.make({
        id: message.id,
        payload: {
          _tag: 'message',
          blocks: message.blocks,
          attachments: message.attachments,
          properties: message.properties,
        },
        sender: { ...Legacy.toSender(message.sender), role: 'user' },
        created: message.created,
        thread,
      }),
    ]);
    return Effect.all([queue, Origins.record(feed, [message.id])], { concurrency: 'unbounded' }).pipe(
      Effect.as(message),
    );
  }

  /**
   * Retires a queued item without a turn: an alarm fires, a message is cancelled, and a turn that died consuming a
   * message is closed as interrupted. A message whose turn ended is already out of the queue, so acking it writes
   * nothing.
   */
  ack(feed: Feed.Feed, item: Message.Message | Alarm.Alarm): Effect.Effect<void, never, Database.Service> {
    return Effect.gen(function* () {
      const { state } = yield* TrajectoryStore.load(feed, Reducer.session);
      if (Obj.instanceOf(Alarm.Alarm, item)) {
        if (state.alarms.some((alarm) => alarm.id === item.id)) {
          yield* TrajectoryStore.append(feed, [
            Trajectory.make({ payload: { _tag: 'alarmFire', alarm: item.id }, sender: ALARM }),
          ]);
        }
      } else if (state.queue.includes(item.id)) {
        yield* TrajectoryStore.append(feed, [
          Trajectory.make({ payload: { _tag: 'promptCancel', message: item.id }, sender: { role: 'assistant' } }),
        ]);
      } else {
        yield* TrajectoryStore.resumeInterrupted(feed, { message: item.id });
      }
    });
  }

  /**
   * Schedules an alarm. Multiple alarms may be pending.
   */
  setAlarm(feed: Feed.Feed, props: SetAlarmProps): Effect.Effect<Alarm.Alarm, never, Database.Service> {
    const alarm = Alarm.make(props);
    return TrajectoryStore.append(feed, [
      Trajectory.make({
        id: alarm.id,
        payload: { _tag: 'alarmSet', wakeAt: alarm.wakeAt, message: alarm.message },
        sender: ALARM,
        created: alarm.created,
      }),
    ]).pipe(Effect.as(alarm));
  }

  /**
   * Cancels a pending alarm.
   */
  cancelAlarm(feed: Feed.Feed, alarm: Alarm.Alarm): Effect.Effect<void, never, Database.Service> {
    return TrajectoryStore.append(feed, [
      Trajectory.make({ payload: { _tag: 'alarmCancel', alarm: alarm.id }, sender: ALARM }),
    ]);
  }
}

const ALARM: Trajectory.Sender = { role: 'event', name: 'alarm' };

/**
 * A queued thread item as the message the agent process takes a prompt from.
 */
const toQueuedMessage = (item: Reducer.ThreadItem): Message.Message =>
  Message.make({
    id: item.id,
    created: item.created,
    sender: { ...TrajectoryStore.toActor(item.sender), role: 'user' },
    blocks: [...item.blocks],
  });
