//
// Copyright 2026 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Queue from 'effect/Queue';

import type * as Trajectory from '@dxos/compute/Trajectory';
import { type DXN } from '@dxos/keys';
import { log } from '@dxos/log';
import { type Message } from '@dxos/types';

import { type TrajectoryStore } from '../session/index.ts';
import { type MakeTurnProducer } from './turn-producer.ts';

/** Light threads that run at once by default, besides the turn on main. */
export const DEFAULT_THREAD_LIMIT = 3;

/** How often the scheduler re-reads the queue while lanes run, for a prompt whose wake it missed. */
const POLL_MS = 1_000;

/** How often, and for how long, the scheduler waits for a just-started lane to take up its prompt. */
const START_POLL_MS = 25;
const START_TIMEOUT_MS = 10_000;

/**
 * Another agent sharing the chat (multi-tenancy): a prompt that starts with `@<name>` runs on its producer, and the
 * lanes it runs show it as their owner.
 */
export type Tenant = {
  readonly name: string;
  readonly makeTurnProducer: MakeTurnProducer;
  /** Model its turns run on; the chat's when absent. */
  readonly model?: DXN.DXN;
};

export type ThreadingOptions = {
  /**
   * How many light threads there may be, besides the turn on main, for another one to start. One that waits for another
   * thread does not count and goes on once that ends, so for a time more than this may run.
   */
  readonly limit?: number;
  /** Other agents sharing the chat; with any, every prompt runs in a light thread, so each lane has an owner. */
  readonly tenants?: readonly Tenant[];
  /** Owner the process's own lanes show when it shares the chat with tenants. */
  readonly owner?: string;
  /** When each kind of thread joins main; `TrajectoryStore.DEFAULT_THREAD_POLICY` for the modes it leaves out. */
  readonly policy?: Partial<TrajectoryStore.ThreadPolicy>;
};

/** The tenant a prompt addresses with a leading `@<name>`; none means the process's own agent. */
export const tenantOf = (message: Message.Message, tenants: readonly Tenant[] = []): Tenant | undefined => {
  const text = message.blocks
    .flatMap((block) => (block._tag === 'text' ? [block.text] : []))
    .join(' ')
    .trimStart()
    .toLowerCase();
  return tenants.find((tenant) => text.startsWith(`@${tenant.name.toLowerCase()}`));
};

/**
 * What the scheduler needs from the agent process.
 */
export type LaneRunner<R> = {
  /** Prompts waiting for a turn, oldest first. */
  readonly pending: Effect.Effect<readonly Message.Message[], never, R>;
  /** Runs one turn answering `message`, in `thread` when set (on main otherwise), and acks the message. */
  readonly run: (message: Message.Message, thread: Trajectory.ThreadId | undefined) => Effect.Effect<void, never, R>;
  /** Opens a light thread for `message`. */
  readonly open: (message: Message.Message) => Effect.Effect<Trajectory.ThreadId, never, R>;
  /** Joins a thread whose work is done to main, when its merge policy is `auto`; a fork stays open. */
  readonly merge: (thread: Trajectory.ThreadId) => Effect.Effect<void, never, R>;
  /** The fork `message` was sent into, which runs it; none for a prompt on main. */
  readonly forked: (message: Message.Message) => Effect.Effect<Trajectory.ThreadId | undefined, never, R>;
  /**
   * Where the turn that took up `message` and died mid-way ran, so its redelivery runs there again: a light thread, or
   * no thread for main. Undefined when no turn died with it.
   */
  readonly interrupted: (
    message: Message.Message,
  ) => Effect.Effect<{ readonly thread?: Trajectory.ThreadId } | undefined, never, R>;
  /** Where `message` runs when another thread sent it; none for every other prompt. */
  readonly posted: (message: Message.Message) => Posted | undefined;
  /** The subagent thread `message` was delegated to, which runs it; none for a person's prompt. */
  readonly delegated: (message: Message.Message) => Effect.Effect<Trajectory.ThreadId | undefined, never, R>;
  /** The threads that wait for another one, which count against no limit: what they wait for may need the slot. */
  readonly waiting: Effect.Effect<ReadonlySet<Trajectory.ThreadId>, never, R>;
  /** Whether the turn answering `message` has begun and taken it up, so a light thread opened now sees it. */
  readonly started: (message: Message.Message) => Effect.Effect<boolean, never, R>;
};

/** Where a message one thread sent another runs, when that thread did not read it while its turn ran. */
export type Posted = {
  /** The thread it was sent to; absent for the turn on main. */
  readonly thread?: Trajectory.ThreadId;
  /** The thread's running turn read it, so it needs no turn of its own. */
  readonly taken: boolean;
};

type Finished = { readonly id: string; readonly thread?: Trajectory.ThreadId; readonly exit: Exit.Exit<void> };

/**
 * Runs queued prompts in parallel lanes until the queue is drained and every lane has ended: the first prompt runs on
 * main, and a prompt that arrives while lanes run opens a light thread, up to `limit` of them; the rest wait in order.
 * A task delegated to a subagent runs in the thread it was delegated to, up to `limit` subagents besides, and a prompt
 * sent into a fork runs in the fork, one at a time. A message one thread sent another runs in that thread once its
 * turn has ended, before the thread merges. A thread that waits for another one counts against no limit, so waiting
 * threads never keep out the one they wait for. When a thread's turn ends the runner merges it into main if its
 * merge policy says so. `wake` signals a new prompt; a lane that fails fails the run once the others have ended.
 */
export const runLanes = <R>(
  runner: LaneRunner<R>,
  { limit = DEFAULT_THREAD_LIMIT, tenants = [], wake }: ThreadingOptions & { wake: Queue.Dequeue<void> },
): Effect.Effect<void, never, R> =>
  Effect.gen(function* () {
    const finished = yield* Queue.unbounded<Finished>();
    const running = new Map<string, Trajectory.ThreadId | undefined>();
    // Prompts of running lanes whose turn is known to have begun.
    const begun = new Set<string>();
    // Threads of delegated subagents now running, up to `limit` of their own.
    const subagents = new Set<Trajectory.ThreadId>();
    // Forks with a turn running; they count against no limit.
    const forks = new Set<Trajectory.ThreadId>();
    // The set a fork or subagent thread counts in while it runs, to count it there again when a message restarts it.
    const kinds = new Map<Trajectory.ThreadId, Set<Trajectory.ThreadId>>();
    const pendingById = new Map<string, Message.Message>();

    // A light thread snapshots the lanes running when it opens, so a lane started a moment ago (a burst of queued
    // prompts) must have begun its turn first, or the new thread would not see it at all.
    const awaitStarted = Effect.gen(function* () {
      const waiting = () => [...running.keys()].filter((id) => !begun.has(id));
      const check: Effect.Effect<boolean, never, R> = Effect.gen(function* () {
        for (const id of waiting()) {
          const message = pendingById.get(id);
          if (message === undefined || (yield* runner.started(message))) {
            begun.add(id);
          }
        }
        return waiting().length === 0;
      });
      const loop: Effect.Effect<void, never, R> = Effect.flatMap(check, (done) =>
        done ? Effect.void : Effect.flatMap(Effect.sleep(START_POLL_MS), () => loop),
      );
      yield* loop.pipe(Effect.timeoutOption(START_TIMEOUT_MS));
    });
    // Handled in this run: the queue read is eventually consistent, so an acked prompt can still read as pending.
    const handled = new Set<string>();
    // Prompts of turns that died mid-way, kept here until they run: running one closes the dead turn, after which
    // the others that turn had read no longer read as pending.
    const interrupted = new Map<string, { message: Message.Message; thread?: Trajectory.ThreadId }>();
    let failure: Cause.Cause<never> | undefined;

    const start = (message: Message.Message, thread: Trajectory.ThreadId | undefined) =>
      Effect.gen(function* () {
        running.set(message.id, thread);
        pendingById.set(message.id, message);
        handled.add(message.id);
        log('lane start', { message: message.id, thread, running: running.size });
        yield* runner.run(message, thread).pipe(
          Effect.exit,
          Effect.flatMap((exit) => Queue.offer(finished, { id: message.id, thread, exit })),
          Effect.forkChild,
        );
      });

    const settle = ({ id, thread, exit }: Finished) =>
      Effect.gen(function* () {
        running.delete(id);
        begun.delete(id);
        pendingById.delete(id);
        log('lane end', { message: id, thread, success: Exit.isSuccess(exit) });
        if (thread !== undefined) {
          subagents.delete(thread);
          forks.delete(thread);
          yield* runner.merge(thread);
        }
        if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)) {
          failure ??= Cause.die(Cause.squash(exit.cause));
        }
      });

    while (true) {
      if (failure === undefined) {
        const pending = yield* runner.pending;
        const waiting = [
          ...pending,
          ...[...interrupted.values()].flatMap(({ message }) =>
            pending.some(({ id }) => id === message.id) ? [] : [message],
          ),
        ].filter((message) => !handled.has(message.id));
        const resumable = new Map<string, Trajectory.ThreadId>();
        for (const message of waiting) {
          const died = runner.posted(message) === undefined ? yield* runner.interrupted(message) : undefined;
          if (died !== undefined) {
            interrupted.set(message.id, { message, ...died });
            if (died.thread !== undefined) {
              resumable.set(message.id, died.thread);
            }
          }
        }
        // Messages between threads go first: their thread is open already, and new threads may fill the limit.
        const queue = [
          ...waiting.filter((message) => runner.posted(message) !== undefined),
          ...waiting.filter((message) => runner.posted(message) === undefined),
        ];
        const idle = queue.length > 0 ? yield* runner.waiting : new Set<Trajectory.ThreadId>();
        for (const message of queue) {
          const posted = runner.posted(message);
          if (posted !== undefined) {
            if (!posted.taken && ![...running.values()].includes(posted.thread)) {
              if (posted.thread !== undefined) {
                kinds.get(posted.thread)?.add(posted.thread);
              }
              yield* start(message, posted.thread);
            }
            continue;
          }
          const died = interrupted.get(message.id)?.thread;
          if (died !== undefined && [...running.values()].includes(died)) {
            continue;
          }
          const resumed = resumable.get(message.id);
          const subagent = resumed === undefined ? yield* runner.delegated(message) : undefined;
          const fork = resumed === undefined && subagent === undefined ? yield* runner.forked(message) : undefined;
          const lights = [...running.values()].filter(
            (thread) => thread !== undefined && !subagents.has(thread) && !forks.has(thread) && !idle.has(thread),
          ).length;
          if (resumed !== undefined) {
            yield* start(message, resumed);
          } else if (fork !== undefined) {
            // A fork runs its prompts one at a time, beside everything else and against no limit: a person opened it.
            if ([...running.values()].includes(fork)) {
              continue;
            }
            forks.add(fork);
            kinds.set(fork, forks);
            yield* start(message, fork);
          } else if (subagent !== undefined) {
            // Its thread is already open; subagents run beside the light threads, which they do not count against.
            if ([...subagents].filter((thread) => !idle.has(thread)).length >= limit) {
              continue;
            }
            subagents.add(subagent);
            kinds.set(subagent, subagents);
            yield* start(message, subagent);
          } else if (
            // A running fork is apart from main, so a prompt on main still runs on main beside it.
            [...running.values()].every((thread) => thread !== undefined && forks.has(thread)) &&
            tenants.length === 0
          ) {
            yield* start(message, undefined);
          } else if (lights < limit) {
            yield* awaitStarted;
            yield* start(message, yield* runner.open(message));
          } else {
            // Not the end of the queue: a subagent behind this prompt has slots of its own, and a thread may wait for it.
            continue;
          }
        }
      }

      if (running.size === 0) {
        break;
      }

      const next = yield* Effect.raceFirst(
        Queue.take(finished).pipe(Effect.map((done) => [done])),
        Effect.raceFirst(Queue.take(wake), Effect.sleep(POLL_MS)).pipe(Effect.as([])),
      );
      for (const done of [...next, ...(yield* Queue.clear(finished))]) {
        yield* settle(done);
      }
    }

    if (failure !== undefined) {
      return yield* Effect.failCause(failure);
    }
  });
