//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Clock from 'effect/Clock';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as HashMap from 'effect/HashMap';
import * as Option from 'effect/Option';

import * as Agent from '@dxos/compute/Agent';
import type * as Process from '@dxos/compute/Process';
import * as Reducer from '@dxos/compute/Reducer';
import * as Trajectory from '@dxos/compute/Trajectory';
import * as Transcript from '@dxos/compute/Transcript';
import { type Database, Feed, Filter, type Obj, Ref } from '@dxos/echo';
import { log } from '@dxos/log';
import { Message } from '@dxos/types';

import * as Legacy from './Legacy.ts';
import * as Origins from './Origins.ts';
import { lastOn, readItems } from './trajectory-items.ts';
import * as TrajectoryCache from './TrajectoryCache.ts';

export { readItems } from './trajectory-items.ts';

/**
 * The types a host registers to read and write conversations: trajectory events, and the legacy records older feeds
 * still hold (a typed query for an unregistered type matches nothing).
 */
export const types = [Trajectory.Event, ...Legacy.types] as const;

/**
 * A new conversation feed. Its indexing is off: the agent and the chat read the feed in local order rather than
 * through the index, so indexing every event would cost each write for nothing; the host answers its queries from
 * the feed store.
 */
export const makeFeed = (props: Obj.MakeProps<typeof Feed.Feed> = {}): Feed.Feed =>
  Feed.make({ ...props, indexing: { enabled: false } });

/**
 * Every event in `feed`, legacy records converted in place, in local order.
 */
export const read = (feed: Feed.Feed): Effect.Effect<Trajectory.Event[], never, Database.Service> =>
  Effect.map(readItems(feed), Legacy.toEvents);

/**
 * Every message event in `feed` (any thread, queued or consumed), as messages in local order: what a reader that
 * looks for content rather than the model's prompt (a test, an activity view, a relay) wants.
 */
export const messages = (feed: Feed.Feed): Effect.Effect<Message.Message[], never, Database.Service> =>
  Effect.map(read(feed), (events) =>
    events.flatMap((event) =>
      event.payload._tag === 'message'
        ? [
            Message.make({
              id: event.id,
              created: event.created,
              sender: toActor(event.sender),
              blocks: [...event.payload.blocks],
              attachments: event.payload.attachments ? [...event.payload.attachments] : undefined,
              properties: event.payload.properties,
            }),
          ]
        : [],
    ),
  );

/**
 * The main conversation as a reader sees it, as messages in thread order: answers to requests applied, cancelled and
 * rewound items left out, a queued prompt where it waits.
 */
export const threadMessages = (feed: Feed.Feed): Effect.Effect<Message.Message[], never, Database.Service> =>
  Effect.map(load(feed, Reducer.thread), ({ state }) =>
    state.items
      .filter((item) => item.status !== 'cancelled' && item.status !== 'rewound')
      .map((item) =>
        Message.make({ id: item.id, created: item.created, sender: toActor(item.sender), blocks: [...item.blocks] }),
      ),
  );

/** A trajectory sender as a message actor; an `event` sender (alarm, hook, system note) speaks as a user. */
export const toActor = (sender: Trajectory.Sender): Message.Message['sender'] => ({
  role: sender.role === 'event' ? 'user' : sender.role,
  ...(sender.identity ? { identityDid: sender.identity } : {}),
  ...(sender.name ? { name: sender.name } : {}),
  ...(sender.subject ? { subject: sender.subject } : {}),
});

/**
 * Folds `feed` with `reducer`, through the checkpoint cache.
 */
export const load = <S>(
  feed: Feed.Feed,
  reducer: Reducer.Durable<S>,
): Effect.Effect<Reducer.Checkpoint<S>, never, Database.Service> => TrajectoryCache.load(feed, reducer);

/**
 * The conversation a turn in `thread` (absent: the main thread) sends, as messages: a forked feed's origin first,
 * then this feed's prompt.
 */
export const history = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  thread?: Trajectory.ThreadId,
  { policy = DEFAULT_THREAD_POLICY }: { policy?: ThreadPolicy } = {},
): Effect.fn.Return<Message.Message[], never, Database.Service> {
  const { state } = yield* load(feed, Reducer.prompt);
  const origin = state.origin ? yield* originHistory(state.origin) : [];
  const status = thread === undefined ? undefined : siblingStatus(state, thread, policy);
  return [...origin, ...Reducer.promptFor(state, thread).map(toMessage), ...(status ? [status] : [])];
});

/** The message history of the session the calling process works for. */
export const currentHistory: Effect.Effect<
  Message.Message[],
  Agent.NoCurrentSessionError,
  Process.ManagerService | Database.Service
> = Effect.gen(function* () {
  const feed = yield* Agent.currentFeed;
  return yield* history(feed);
});

/** The top-level thread (or main turn) `thread` nests in: a lane of the chat. */
const laneOf = (state: Reducer.PromptState, thread: Trajectory.ThreadId): Trajectory.ThreadId => {
  const parent = state.threads[thread]?.parent;
  return parent === undefined ? thread : laneOf(state, parent);
};

/**
 * When a thread joins main: `auto` as soon as its last turn ends, `manual` only when a person merges it. Behaviour of
 * the session engine, never recorded in the feed, so a policy can change without changing the history.
 */
export type MergePolicy = 'auto' | 'manual';

/** The merge policy of each thread mode. */
export type ThreadPolicy = Readonly<Record<Trajectory.ThreadMode, MergePolicy>>;

/** Light threads and subagents join main when they complete; a fork stays apart until a person merges it. */
export const DEFAULT_THREAD_POLICY: ThreadPolicy = { light: 'auto', fresh: 'auto', fork: 'manual' };

/** A thread's merge policy; a turn, which has no mode, always merges when it ends. */
export const mergePolicyOf = (policy: ThreadPolicy, mode: Trajectory.ThreadMode | undefined): MergePolicy =>
  mode === undefined ? 'auto' : policy[mode];

/**
 * Threads and main turns running beside each other: open buffers with no parent, leaving out threads that wait for a
 * person to merge them (a fork), which are not running even while open.
 */
const runningLanes = (state: Reducer.PromptState, policy: ThreadPolicy): Trajectory.ThreadId[] =>
  Object.entries(state.threads)
    .filter(
      ([, buffer]) => buffer.parent === undefined && !buffer.closed && mergePolicyOf(policy, buffer.mode) === 'auto',
    )
    .map(([id]) => Trajectory.ThreadId.make(id));

/**
 * The latest state of every other lane, after the history of a turn in a light thread, so it knows what changed since
 * its snapshot without the snapshot moving (which would cost the prompt cache).
 */
const siblingStatus = (
  state: Reducer.PromptState,
  thread: Trajectory.ThreadId,
  policy: ThreadPolicy,
): Message.Message | undefined => {
  const own = laneOf(state, thread);
  if (state.threads[own]?.entries.some((entry) => entry.ephemeral) !== true) {
    return undefined;
  }
  const others = runningLanes(state, policy).filter((id) => id !== own);
  if (others.length === 0) {
    return undefined;
  }
  const lines = others.map((id) =>
    Transcript.status({
      id,
      purpose: state.threads[id]?.purpose,
      status: 'running',
      entries: Reducer.promptFor(state, id)
        .filter((entry) => !entry.ephemeral)
        .slice(-1),
    }),
  );
  return Message.make({
    sender: { role: 'user', name: 'threads' },
    blocks: [{ _tag: 'text', text: lines.join('\n'), disposition: 'synthetic' }],
  });
};

/**
 * Starts a thread: `opener` becomes the base of a new branch, forked at the last item of `parent` (absent: main), and
 * `rest` continue the branch. Returns the thread's id, the branch's. Writers never append to a branch another writer
 * owns, so the agent's work stays off the reader's main branch.
 */
const openThread = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  parent: Trajectory.ThreadId | undefined,
  opener: Trajectory.Event,
  rest: readonly Trajectory.Event[] = [],
): Effect.fn.Return<Trajectory.ThreadId, never, Database.Service> {
  const at = yield* lastOn(feed, parent);
  if (at === undefined) {
    // A turn always follows a prompt on main, so a thread with nothing to fork from is a caller's bug.
    return yield* Effect.die(new Error(`Thread ${parent ?? 'main'} has no event to fork a thread from.`));
  }
  // A thread on the feed that is not in the record is taken for another device's, and nothing here would end it.
  return yield* Feed.fork(feed, [opener, ...rest], { at }).pipe(
    Effect.tap((thread) => Origins.record(feed, [thread, ...rest.map(({ id }) => id)])),
    Effect.uninterruptible,
  );
});

/**
 * Opens a light thread for a prompt that arrives while other lanes run: it forks main and starts with a transcript of
 * every running lane.
 */
export const openLightThread = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  {
    purpose,
    owner,
    policy = DEFAULT_THREAD_POLICY,
  }: { purpose?: string; owner?: Trajectory.Sender; policy?: ThreadPolicy } = {},
): Effect.fn.Return<Trajectory.ThreadId, never, Database.Service> {
  const { state, head } = yield* load(feed, Reducer.prompt);
  const open = Trajectory.make({
    payload: {
      _tag: 'threadOpen',
      mode: 'light',
      ...(head !== undefined ? { from: { event: head } } : {}),
      ...(purpose !== undefined ? { purpose } : {}),
      siblings: runningLanes(state, policy),
    },
    sender: owner ?? { role: 'assistant' },
  });
  return yield* openThread(feed, undefined, open);
});

/**
 * Forks the conversation at a past event of main: a thread that sees main up to `from` and then only its own work,
 * and that stays apart from main until a person merges it ({@link mergeFork}). Prompts go into it with the thread
 * named on the queued message.
 */
export const forkThread = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  { from, purpose, owner }: { from: Trajectory.EventId; purpose?: string; owner?: Trajectory.Sender },
): Effect.fn.Return<Trajectory.ThreadId, never, Database.Service> {
  const { state } = yield* load(feed, Reducer.prompt);
  // The fork sees main as it stood once `from` was in it (the reducer works that out from `from`).
  const entry = state.entries.find((entry) => entry.source.includes(from));
  if (entry === undefined) {
    return yield* Effect.die(new Error(`Event ${from} is not on main, so nothing can fork from it.`));
  }
  // The branch attaches to main's own last event at or before that point, which a walk of the fork can reach.
  const mainEvents = yield* Feed.walk(feed, Filter.type(Trajectory.Event), { branch: null, order: 'desc' }).run;
  const at = mainEvents.find((event) =>
    Option.match(HashMap.get(state.positions, event.id), {
      onNone: () => false,
      onSome: (position) => position <= entry.at,
    }),
  );
  if (at === undefined) {
    return yield* Effect.die(new Error(`Main has no event to fork ${from} from.`));
  }
  const open = Trajectory.make({
    payload: {
      _tag: 'threadOpen',
      mode: 'fork',
      from: { event: from },
      ...(purpose !== undefined ? { purpose } : {}),
    },
    sender: owner ?? { role: 'assistant' },
  });
  return yield* Feed.fork(feed, [open], { at });
});

/**
 * Opens a thread for work asked for in a chat between people, whose messages share `feed`: a fork under `message` that
 * starts with no history, as the chat is another conversation, and that never joins main. Prompts go into it with the
 * thread named; {@link threadAnswer} reads what it concluded and {@link closeThread} ends it.
 */
export const openChatThread = (
  feed: Feed.Feed,
  { message, purpose }: { message: Message.Message; purpose?: string },
): Effect.Effect<Trajectory.ThreadId, never, Database.Service> =>
  Feed.fork(
    feed,
    [
      Trajectory.make({
        payload: {
          _tag: 'threadOpen',
          mode: 'fork',
          from: { feed: Ref.make(feed), event: message.id },
          ...(purpose !== undefined ? { purpose } : {}),
        },
        sender: { role: 'assistant' },
      }),
    ],
    { at: message },
  );

/** The text of a thread's last assistant message; undefined when it said nothing. */
export const threadAnswer = (
  feed: Feed.Feed,
  thread: Trajectory.ThreadId,
): Effect.Effect<string | undefined, never, Database.Service> =>
  Effect.map(load(feed, Reducer.thread), ({ state }) => finalAnswer(state, thread) || undefined);

/**
 * The last thing the assistant said in the turn or thread that answered `prompt`, up to the next prompt there: one a
 * person typed, or one of `others`. What the harness adds along the way (a background tool's result) is part of the
 * answer's turn, and so is a prompt the running turn took up. Undefined when the assistant said nothing.
 */
export const answerTo = (
  feed: Feed.Feed,
  prompt: Trajectory.EventId,
  { others = new Set() }: { others?: ReadonlySet<Trajectory.EventId> } = {},
): Effect.Effect<string | undefined, never, Database.Service> =>
  Effect.map(load(feed, Reducer.thread), ({ state }) => {
    const start = state.items.findIndex(({ id, status }) => id === prompt && status === 'consumed');
    if (start === -1) {
      return undefined;
    }
    const { lane, thread } = state.items[start];
    const turn = state.items.slice(start + 1).filter((item) => item.lane === lane);
    const next = turn.findIndex(
      (item) =>
        (item.thread === undefined || item.thread !== thread) &&
        (others.has(item.id) ||
          (item.sender.role === 'user' &&
            item.blocks.some((block) => block._tag === 'text' && block.disposition !== 'synthetic'))),
    );
    return lastAnswer(next === -1 ? turn : turn.slice(0, next)) || undefined;
  });

/**
 * Waits until the turn or thread that took `prompt` has ended, or the prompt was withdrawn, and tells whether it
 * failed. The process that runs the turn may go on past that: it stays for an alarm the agent set for later.
 */
export const waitForAnswer = (
  feed: Feed.Feed,
  prompt: Trajectory.EventId,
): Effect.Effect<'done' | 'failed', never, Database.Service> =>
  Effect.gen(function* () {
    const { items, lanes } = yield* pollView(feed, (view) => {
      const item = view.items.find(({ id }) => id === prompt);
      return (
        item !== undefined &&
        item.status !== 'queued' &&
        (item.status !== 'consumed' || item.lane === undefined || hasEnded(view, item.lane))
      );
    });
    const item = items.find(({ id }) => id === prompt);
    if (item?.status !== 'consumed') {
      return 'done';
    }
    if (lanes.some(({ id, status }) => id === item.lane && status === 'failed')) {
      return 'failed';
    }
    // A fork outlives its turns, so only the turn's own end says that it failed.
    const failed = (yield* read(feed)).some(
      (event) =>
        event.payload._tag === 'turnEnd' &&
        event.payload.finishReason === 'error' &&
        Trajectory.threadOf(event) === item.thread,
    );
    return failed ? 'failed' : 'done';
  });

/** Ends a thread without joining it to main. */
export const closeThread = (
  feed: Feed.Feed,
  thread: Trajectory.ThreadId,
  status: Trajectory.ThreadStatus = 'completed',
): Effect.Effect<void, never, Database.Service> =>
  append(feed, [Trajectory.make({ payload: { _tag: 'threadClose', status }, sender: { role: 'assistant' }, thread })]);

/**
 * The fork a queued prompt was sent into, while that fork is open; none for a prompt on main. Its turn runs in the
 * fork and joins the fork, not main.
 */
export const forkOf = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  message: Trajectory.EventId,
): Effect.fn.Return<Trajectory.ThreadId | undefined, never, Database.Service> {
  const { state: view } = yield* load(feed, Reducer.thread);
  const item = view.items.find((item) => item.id === message && item.status === 'queued');
  const lane = item?.thread === undefined ? undefined : view.lanes.find((lane) => lane.id === item.thread);
  if (lane?.kind !== 'fork') {
    return undefined;
  }
  const { state } = yield* load(feed, Reducer.prompt);
  const buffer = state.threads[lane.id];
  return buffer !== undefined && !buffer.closed ? lane.id : undefined;
});

/** Who a delegated subagent's lane names as its owner. */
export const SUBAGENT: Trajectory.Sender = { role: 'assistant', name: 'subagent' };

/**
 * Delegates `task` to a subagent: opens a fresh thread on main, which starts with nothing but the task, and queues the
 * task in it for the lane scheduler to run in the background. Returns the thread's id, which `waitForThread` takes.
 */
export const delegate = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  { task, purpose }: { task: string; purpose?: string },
): Effect.fn.Return<Trajectory.ThreadId, never, Database.Service> {
  const open = Trajectory.make({
    payload: { _tag: 'threadOpen', mode: 'fresh', ...(purpose !== undefined ? { purpose } : {}) },
    sender: SUBAGENT,
  });
  // A queued prompt is a user message; named `task`, it reads as the subagent's brief rather than a person's words.
  const prompt = Trajectory.make({
    payload: { _tag: 'message', blocks: [{ _tag: 'text', text: task }] },
    sender: { role: 'user', name: 'task' },
  });
  return yield* openThread(feed, undefined, open, [prompt]);
});

/**
 * The subagent thread a queued message was delegated to, while that thread runs; none for a person's prompt.
 */
export const delegatedThread = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  message: Trajectory.EventId,
): Effect.fn.Return<Trajectory.ThreadId | undefined, never, Database.Service> {
  const { state } = yield* load(feed, Reducer.thread);
  const item = state.items.find((item) => item.id === message && item.status === 'queued');
  const lane = item?.thread === undefined ? undefined : state.lanes.find((lane) => lane.id === item.thread);
  return lane?.kind === 'fresh' && lane.status === 'running' ? lane.id : undefined;
});

/** The text of a lane's last assistant message: what a subagent answers. */
const finalAnswer = (view: Reducer.ThreadView, lane: Trajectory.ThreadId): string =>
  lastAnswer(view.items.filter((item) => item.lane === lane));

const lastAnswer = (items: Reducer.ThreadView['items']): string =>
  items
    .filter((item) => item.sender.role === 'assistant' && item.status !== 'rewound')
    .map((item) => Message.extractText(Message.make({ sender: 'assistant', blocks: [...item.blocks] })).trim())
    .filter((value) => value.length > 0)
    .at(-1) ?? '';

/** How a subagent's answer reads in the conversation that delegated to it. */
const subagentAnswer = (lane: Reducer.Lane | undefined, id: Trajectory.ThreadId, answer: string) =>
  `Subagent ${lane?.purpose ? `"${lane.purpose}" ` : ''}(thread ${id}) finished:\n\n${answer || '(no answer)'}`;

/**
 * Joins a thread whose work is done to main. A light thread's entries follow what main holds now, as one block,
 * without its snapshot; a fresh thread (a subagent) never saw main, so only its final answer joins, as a summary.
 */
export const mergeThread = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  thread: Trajectory.ThreadId,
  sender: Trajectory.Sender = { role: 'assistant' },
  { policy = DEFAULT_THREAD_POLICY }: { policy?: ThreadPolicy } = {},
): Effect.fn.Return<void, never, Database.Service> {
  const { state: view } = yield* load(feed, Reducer.thread);
  const lane = view.lanes.find((lane) => lane.id === thread);
  // A thread a person merges (a fork) stays open when its turn ends.
  if (lane !== undefined && lane.kind !== 'turn' && mergePolicyOf(policy, lane.kind) === 'manual') {
    return;
  }
  // Written on the thread's own branch, which ends it there.
  if (lane?.kind !== 'fresh') {
    yield* append(feed, [Trajectory.make({ payload: { _tag: 'threadMerge', mode: 'raw' }, sender, thread })]);
    return;
  }
  const summary = subagentAnswer(lane, thread, finalAnswer(view, thread));
  yield* append(feed, [
    Trajectory.make({
      payload: { _tag: 'threadMerge', mode: 'summary', summary: [{ _tag: 'text', text: summary }] },
      sender,
      thread,
    }),
  ]);
});

/**
 * A person merges a fork into main: by default a summary holding the fork's final answer, or the whole fork (`raw`).
 */
export const mergeFork = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  thread: Trajectory.ThreadId,
  {
    mode = 'summary',
    sender = { role: 'user' },
  }: { mode?: Trajectory.ThreadMerge['mode']; sender?: Trajectory.Sender } = {},
): Effect.fn.Return<void, never, Database.Service> {
  if (mode === 'raw') {
    yield* append(feed, [Trajectory.make({ payload: { _tag: 'threadMerge', mode: 'raw' }, sender, thread })]);
    return;
  }
  const { state: view } = yield* load(feed, Reducer.thread);
  const lane = view.lanes.find((lane) => lane.id === thread);
  const answer = finalAnswer(view, thread);
  const text = `${lane?.purpose ? `Fork "${lane.purpose}"` : 'A fork'} concluded:\n\n${answer}`;
  yield* append(feed, [
    Trajectory.make({
      payload: { _tag: 'threadMerge', mode: 'summary', summary: [{ _tag: 'text', text }] },
      sender,
      thread,
    }),
  ]);
});

/** Sender name of a message one thread sends another. */
export const BETWEEN_THREADS = 'thread';

/** How often what waits for a lane looks at it. */
const WAIT_POLL_MS = 500;

/** How long a lane may have no turn and no queued prompt before it counts as dead: a moment passes between two turns. */
const IDLE_LANE_MS = 5_000;

const isActive = (lane: Reducer.Lane | undefined): boolean => lane?.status === 'running' || lane?.status === 'waiting';

/** The threads that wait for `lane`, directly or through others, in the order they do. */
const waitersOf = (view: Reducer.ThreadView, lane: Trajectory.ThreadId): readonly Trajectory.ThreadId[] => {
  const waiters: Trajectory.ThreadId[] = [];
  let found: readonly Trajectory.ThreadId[] = [lane];
  while (found.length > 0) {
    found = view.lanes
      .filter(
        ({ id, status, waitingOn }) => status === 'waiting' && waitingOn !== undefined && found.includes(waitingOn),
      )
      .map(({ id }) => id)
      .filter((id) => id !== lane && !waiters.includes(id));
    waiters.push(...found);
  }
  return waiters;
};

const WHAT_INSTEAD =
  'Do not wait for it again. Finish your request with what you have, or hand it over with `thread_send` and `finish`.';

/** Why a wait of a lane others wait for was refused, and what its model can do. */
const refusedWait = (target: Trajectory.ThreadId, waiters: readonly Trajectory.ThreadId[]) =>
  `Waiting for thread ${target} would never end: ${waiters.length === 1 ? 'thread' : 'threads'} ${waiters.join(', ')} ` +
  `already ${waiters.length === 1 ? 'waits' : 'wait'} for this one. ${WHAT_INSTEAD}`;

const hasEnded = (view: Reducer.ThreadView, id: Trajectory.ThreadId): boolean => {
  const lane = view.lanes.find((lane) => lane.id === id);
  return lane !== undefined && lane.status !== 'running' && lane.status !== 'waiting';
};

const pollView = (
  feed: Feed.Feed,
  done: (view: Reducer.ThreadView) => boolean,
): Effect.Effect<Reducer.ThreadView, never, Database.Service> =>
  Effect.flatMap(load(feed, Reducer.thread), ({ state }) =>
    done(state) ? Effect.succeed(state) : Effect.flatMap(Effect.sleep(WAIT_POLL_MS), () => pollView(feed, done)),
  );

/**
 * Waits for the lane `on` to end, recording the wait in `turn`'s thread, and returns what the lane did as text; a
 * lane that is still running after `timeout` is reported as such rather than waited for forever.
 *
 * Lanes never wait for each other in a circle. A wait that would close one is refused; when two are recorded at the same
 * moment, by any processes, the one {@link Reducer.givesWay} names ends. A lane nothing works on counts as ended after
 * `idle`. One turn waits for one lane at a time (see `ThreadToolkit`), or its other waits would not show here.
 */
export const waitForThread = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  {
    turn,
    on,
    timeout = 20 * 60_000,
    idle = IDLE_LANE_MS,
  }: { turn: Trajectory.ThreadId; on: Trajectory.ThreadId; timeout?: number; idle?: number },
): Effect.fn.Return<string, never, Database.Service> {
  const initial = (yield* load(feed, Reducer.thread)).state;
  const target = initial.laneOf[on] ?? on;
  const targetLane = initial.lanes.find((lane) => lane.id === target);
  if (targetLane === undefined) {
    return `There is no thread ${on}.`;
  }
  const own = initial.laneOf[turn];
  if (own === target) {
    return 'A thread cannot wait for itself.';
  }
  // Every twin names the lane that took the request up first, so two twins of one lane are told by it.
  const firstOf = (lane: Reducer.Lane) => lane.twinOf ?? lane.id;
  const ownLane = initial.lanes.find((lane) => lane.id === own);
  if (ownLane !== undefined && firstOf(ownLane) === firstOf(targetLane)) {
    return `Thread ${target} answers the same request as this one. ${WHAT_INSTEAD}`;
  }
  const waiters = own === undefined ? [] : waitersOf(initial, own);
  if (isActive(targetLane) && waiters.includes(target)) {
    return refusedWait(target, waiters);
  }
  let wait: Trajectory.EventId | undefined;
  const record = Effect.suspend(() => {
    const event = Trajectory.make({
      payload: { _tag: 'threadWait', on: target },
      sender: { role: 'assistant' },
      thread: turn,
    });
    wait = event.id;
    return append(feed, [event]);
  });
  yield* record;

  type Outcome =
    | { readonly _tag: 'ended'; readonly dead: boolean; readonly view: Reducer.ThreadView }
    | { readonly _tag: 'refused'; readonly text: string };
  let recorded = false;
  let idleSince: number | undefined;
  const look: Effect.Effect<Outcome | undefined, never, Database.Service> = Effect.gen(function* () {
    const { state: view } = yield* load(feed, Reducer.thread);
    const lane = view.lanes.find((lane) => lane.id === target);
    if (!isActive(lane)) {
      return { _tag: 'ended', dead: false, view } as const;
    }

    if (own !== undefined) {
      const cycle = Reducer.waitCycle(view, own);
      if (cycle.length > 0 && Reducer.givesWay(cycle) === own) {
        return { _tag: 'refused', text: refusedWait(target, waitersOf(view, own)) } as const;
      }
      const current = view.lanes.find((lane) => lane.id === own);
      const waiting = current?.status === 'waiting' && current.waitingOn === target;
      if (recorded && !waiting && current?.status === 'running') {
        // Another tool of the turn wrote its result, which ends a wait in the view; the others must still see this one.
        recorded = false;
        yield* record;
      } else {
        // What ended the wait may have come before this look; `view` may be older than the feed, so the next one tells.
        recorded ||= waiting || (yield* read(feed)).some(({ id }) => id === wait);
      }
    }

    const { state: session } = yield* load(feed, Reducer.session);
    const works =
      session.turns.some((open) => view.laneOf[open] === target) ||
      // Which thread a message between threads is for is known only to the process that runs them, so any may be.
      view.items.some(
        ({ thread, status, sender }) =>
          status === 'queued' && (thread === target || (thread === undefined && sender.name === BETWEEN_THREADS)),
      );
    const now = yield* Clock.currentTimeMillis;
    idleSince = works ? undefined : (idleSince ?? now);
    return idleSince !== undefined && now - idleSince >= idle
      ? ({ _tag: 'ended', dead: true, view } as const)
      : undefined;
  });
  const poll: Effect.Effect<Outcome, never, Database.Service> = Effect.flatMap(look, (outcome) =>
    outcome !== undefined ? Effect.succeed(outcome) : Effect.flatMap(Effect.sleep(WAIT_POLL_MS), () => poll),
  );
  const outcome = yield* poll.pipe(Effect.timeoutOption(timeout));
  if (Option.isNone(outcome)) {
    return `Thread ${target} is still running.`;
  }
  if (outcome.value._tag === 'refused') {
    return outcome.value.text;
  }
  const { view, dead } = outcome.value;
  const stopped = dead ? `Nothing works on thread ${target} any more, and it did not finish. What it did:\n\n` : '';
  const lane = view.lanes.find((lane) => lane.id === target);
  if (lane?.kind === 'fresh') {
    return dead
      ? `${stopped}${finalAnswer(view, target) || '(nothing)'}`
      : subagentAnswer(lane, target, finalAnswer(view, target));
  }
  const entries = view.items
    .filter((item) => item.lane === target && item.status !== 'rewound')
    .map((item) => ({ role: item.sender.role, name: item.sender.name, blocks: item.blocks }));
  return stopped + Transcript.render({ id: target, purpose: lane?.purpose, status: 'done', entries });
});

/**
 * The prompt of the conversation a fork continues, up to and including the entry holding `origin.event`.
 */
const originHistory = Effect.fnUntraced(function* (
  origin: Trajectory.ThreadOrigin,
): Effect.fn.Return<Message.Message[], never, Database.Service> {
  const source = origin.feed?.target;
  if (!source) {
    return [];
  }

  const messages = yield* history(source);
  const cutoff = messages.findIndex((message) => message.id === origin.event);
  // A fork point the source no longer shows would otherwise splice in history the fork never had.
  return cutoff === -1 ? [] : messages.slice(0, cutoff + 1);
});

/** Messages already made for prompt entries: entries are immutable and keep their identity across loads. */
const entryMessages = new WeakMap<Reducer.PromptEntry, Message.Message>();

/**
 * A prompt entry as the message the model layer takes; its id is the first source event, so a reference to that
 * event (a fork point, a rewind) still names it.
 */
export const toMessage = (entry: Reducer.PromptEntry): Message.Message => {
  const cached = entryMessages.get(entry);
  if (cached) {
    return cached;
  }
  const message = Message.make({
    id: entry.source[0],
    sender: { role: entry.role === 'event' ? 'user' : entry.role, ...(entry.name ? { name: entry.name } : {}) },
    blocks: [...entry.blocks],
  });
  entryMessages.set(entry, message);
  return message;
};

/**
 * Appends events in one batch: the feed splits it into a few transactions instead of one per event.
 */
export const append = (
  feed: Feed.Feed,
  events: readonly Trajectory.Event[],
): Effect.Effect<void, never, Database.Service> => (events.length > 0 ? Feed.append(feed, [...events]) : Effect.void);

/**
 * Withdraws a prompt no turn has taken up yet: it leaves the queue and never reaches the model.
 */
export const cancelPrompt = (
  feed: Feed.Feed,
  message: Trajectory.EventId,
): Effect.Effect<void, never, Database.Service> =>
  append(feed, [Trajectory.make({ payload: { _tag: 'promptCancel', message }, sender: { role: 'user' } })]);

/** Whether `message` was withdrawn before any turn took it up: of a cancel and a consume, the first on the feed counts. */
export const isWithdrawn = (
  feed: Feed.Feed,
  message: Trajectory.EventId,
): Effect.Effect<boolean, never, Database.Service> =>
  Effect.map(load(feed, Reducer.thread), ({ state }) =>
    state.items.some(({ id, status }) => id === message && status === 'cancelled'),
  );

/**
 * Discards the conversation from `from` on (edit-and-resend): the next turn continues from what precedes it.
 */
export const rewind = (feed: Feed.Feed, from: Trajectory.EventId): Effect.Effect<void, never, Database.Service> =>
  append(feed, [Trajectory.make({ payload: { _tag: 'rewind', from }, sender: { role: 'user' } })]);

/**
 * Records an exchange that ran outside a model turn (a slash command and its result) as a prompt consumed on the
 * spot and its reply, so it reads like any other exchange in the conversation.
 */
export const appendExchange = (
  feed: Feed.Feed,
  { prompt, reply }: { prompt: string; reply: string },
): Effect.Effect<void, never, Database.Service> => {
  const message = Trajectory.make({
    payload: { _tag: 'message', blocks: [{ _tag: 'text', text: prompt }] },
    sender: { role: 'user' },
  });
  return append(feed, [
    message,
    Trajectory.make({ payload: { _tag: 'promptConsume', message: message.id }, sender: { role: 'assistant' } }),
    Trajectory.make({
      payload: { _tag: 'message', blocks: [{ _tag: 'text', text: reply }] },
      sender: { role: 'assistant' },
    }),
  ]);
};

/**
 * Records messages a writer produced outside an agent turn (a relay, a supervisor note, an external harness) as
 * events, keeping their ids. A user message among them already belongs to the conversation, so it is consumed on the
 * spot rather than queued.
 */
export const appendMessages = (
  feed: Feed.Feed,
  messages: readonly Message.Message[],
  options: { thread?: Trajectory.ThreadId } = {},
): Effect.Effect<void, never, Database.Service> =>
  append(
    feed,
    messages.flatMap((message) => {
      const event = Trajectory.make({
        id: message.id,
        payload: {
          _tag: 'message',
          blocks: message.blocks,
          attachments: message.attachments,
          properties: message.properties,
        },
        sender: Legacy.toSender(message.sender),
        thread: options.thread,
        created: message.created,
      });
      return message.sender.role === 'user'
        ? [
            event,
            Trajectory.make({
              payload: { _tag: 'promptConsume', message: message.id },
              sender: { role: 'assistant' },
              thread: options.thread,
            }),
          ]
        : [event];
    }),
  );

/**
 * The queued record a turn answers: a message it consumes, or an alarm it fires.
 */
export type TurnSource = { readonly message: Trajectory.EventId } | { readonly alarm: Trajectory.EventId };

const ALARM: Trajectory.Sender = { role: 'event', name: 'alarm' };

const SYSTEM: Trajectory.Sender = { role: 'event', name: 'system' };

/**
 * Puts a direct prompt (one that was never queued) on the main thread, so the turn that answers it forks after it and
 * takes it as it takes a queued prompt. Returns the source that turn answers; a queued source or a resumed turn
 * writes nothing.
 */
export const postPrompt = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  prompt: Message.Message,
  source?: TurnSource,
  { resumed = false }: { resumed?: boolean } = {},
): Effect.fn.Return<TurnSource | undefined, never, Database.Service> {
  if (source !== undefined || resumed) {
    return source;
  }
  // A prompt on the feed that is not in the record is taken for another device's, and nothing here would withdraw it.
  yield* append(feed, [promptMessage(prompt)]).pipe(
    Effect.andThen(Origins.record(feed, [prompt.id])),
    Effect.uninterruptible,
  );
  return { message: prompt.id };
});

/**
 * The thread of the turn whose `turnBegin` has id `begin`, for a writer that keys a turn by that event (a hosted
 * agent's turn key) and picks it up later; none when the feed does not hold it.
 */
export const turnThread = (
  feed: Feed.Feed,
  begin: Trajectory.EventId,
): Effect.Effect<Trajectory.ThreadId | undefined, never, Database.Service> =>
  Effect.map(read(feed), (events) => {
    const opener = events.find((event) => event.id === begin);
    return opener === undefined ? undefined : Trajectory.threadOf(opener);
  });

/**
 * Opens a turn: a `turnBegin` that forks a branch of its own from `thread` (absent: main), recording the last item
 * this replica has folded as what the turn saw. Returns the turn's thread, the branch every event of the turn
 * continues.
 */
export const beginTurn = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  {
    id,
    model,
    thread,
  }: { id?: Trajectory.EventId; model?: Trajectory.TurnBegin['model']; thread?: Trajectory.ThreadId } = {},
): Effect.fn.Return<Trajectory.ThreadId, never, Database.Service> {
  const { head } = yield* load(feed, Reducer.prompt);
  const begin = Trajectory.make({
    // Set when the turn already has an id elsewhere (a hosted agent's turn key), so a resumed turn is the same one.
    id,
    payload: {
      _tag: 'turnBegin',
      model,
      from: head !== undefined ? { ...(thread !== undefined ? { thread } : {}), event: head } : undefined,
    },
    sender: { role: 'assistant' },
  });
  return yield* openThread(feed, thread, begin);
});

const promptMessage = (prompt: Message.Message, thread?: Trajectory.ThreadId, sender?: Trajectory.Sender) =>
  Trajectory.make({
    id: prompt.id,
    payload: {
      _tag: 'message',
      blocks: prompt.blocks,
      attachments: prompt.attachments,
      properties: prompt.properties,
    },
    sender: sender ?? Legacy.toSender(prompt.sender),
    thread,
    created: prompt.created,
  });

/**
 * The events that put a turn's prompt into the conversation: a queued source is consumed (a message) or fired (an
 * alarm, whose wake-up text is `prompt`) rather than copied; a direct prompt goes on the main thread and is consumed.
 */
export const promptEvents = (
  prompt: Message.Message,
  turn: Trajectory.ThreadId,
  source?: TurnSource,
  { resumed = false }: { resumed?: boolean } = {},
): Trajectory.Event[] => {
  if (resumed) {
    return [];
  }
  if (source && 'message' in source) {
    return [consume(source.message, turn)];
  }
  if (source) {
    return [
      Trajectory.make({ payload: { _tag: 'alarmFire', alarm: source.alarm }, sender: ALARM, thread: turn }),
      promptMessage(prompt, turn, ALARM),
    ];
  }
  return [promptMessage(prompt), consume(prompt.id, turn)];
};

const consume = (message: Trajectory.EventId, thread: Trajectory.ThreadId): Trajectory.Event =>
  Trajectory.make({ payload: { _tag: 'promptConsume', message }, sender: { role: 'assistant' }, thread });

/**
 * The turn that consumed `message` and never ended: its writer died mid-turn, so the message is still owed a reply.
 */
export const interruptedTurn = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  message: Trajectory.EventId,
): Effect.fn.Return<Trajectory.ThreadId | undefined, never, Database.Service> {
  const { state: session } = yield* load(feed, Reducer.session);
  const { state: thread } = yield* load(feed, Reducer.thread);
  const item = thread.items.find((item) => item.id === message);
  return item?.status === 'consumed' && item.thread !== undefined && session.turns.includes(item.thread)
    ? item.thread
    : undefined;
});

/**
 * Where the turn that consumed `message` and never ended ran, so a redelivery runs there again: its light thread, or
 * no thread when it ran on main or the thread has already ended. Undefined when no turn died with the message.
 */
export const interruptedLane = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  message: Trajectory.EventId,
): Effect.fn.Return<{ thread?: Trajectory.ThreadId } | undefined, never, Database.Service> {
  const turn = yield* interruptedTurn(feed, message);
  if (turn === undefined) {
    return undefined;
  }
  const { state } = yield* load(feed, Reducer.prompt);
  const parent = state.threads[turn]?.parent;
  return parent !== undefined && state.threads[parent] && !state.threads[parent].closed ? { thread: parent } : {};
});

/**
 * Ends the threads whose work died with their process, and joins what they did to main as a stopped thread's is: left
 * open they would read as running for good, and a thread that waits for one would wait in vain. A turn on main or in a
 * fork that died ends too. What one of the `pending` prompts goes on with stays open. Only for a process that runs the
 * feed's threads, has none running, and keeps other processes out (`ChatLock`). That lock does not reach another device,
 * so what this one did not begin (`Origins`) stays open too.
 */
export const endAbandonedThreads = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  { pending, policy = DEFAULT_THREAD_POLICY }: { pending: readonly Message.Message[]; policy?: ThreadPolicy },
): Effect.fn.Return<void, never, Database.Service> {
  const { state: view } = yield* load(feed, Reducer.thread);
  const { state: session } = yield* load(feed, Reducer.session);
  const waiting = new Set(pending.map(({ id }) => id));
  const resumed = view.items.filter(({ id }) => waiting.has(id));
  const active = view.lanes.filter(isActive);
  const open = [...new Set([...session.turns, ...active.map(({ id }) => id)])];
  const { here } = yield* Origins.locate(feed, open);
  const turns = session.turns.filter((turn) => here.has(turn) && !resumed.some(({ thread }) => thread === turn));
  if (turns.length > 0) {
    log.info('ending turns their process abandoned', { turns });
    yield* append(feed, turns.map(interrupted));
  }
  const abandoned = active.filter(
    (lane) =>
      (lane.kind === 'light' || lane.kind === 'fresh') &&
      here.has(lane.id) &&
      !session.turns.some((turn) => view.laneOf[turn] === lane.id && !here.has(turn)) &&
      mergePolicyOf(policy, lane.kind) === 'auto' &&
      !resumed.some((item) => item.lane === lane.id || item.thread === lane.id),
  );
  for (const lane of abandoned) {
    log.info('ending a thread its process abandoned', { thread: lane.id, started: lane.created });
    yield* mergeThread(feed, lane.id, undefined, { policy });
  }
  // One not read yet is not over: it was recorded a moment ago.
  const seen = new Set<string>([...view.items.map(({ id }) => id), ...Object.keys(view.laneOf)]);
  const kept = new Set<string>([...open, ...session.queue]);
  yield* Origins.prune(feed, (id) => seen.has(id) && !kept.has(id));
});

/**
 * Prepares a turn that redelivers `source`: when the message was consumed by a turn that never ended, closes that
 * turn as interrupted (its partial output joins the conversation) and returns true, so the new turn does not consume
 * the message again.
 */
export const resumeInterrupted = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  source?: TurnSource,
): Effect.fn.Return<boolean, never, Database.Service> {
  const dead = source && 'message' in source ? yield* interruptedTurn(feed, source.message) : undefined;
  if (dead === undefined) {
    return false;
  }
  yield* append(feed, [interrupted(dead)]);
  return true;
});

/** Ends `turn` on its own branch. */
const interrupted = (turn: Trajectory.ThreadId): Trajectory.Event =>
  Trajectory.make({
    payload: { _tag: 'turnEnd', finishReason: 'other', error: 'interrupted' },
    sender: { role: 'assistant' },
    thread: turn,
  });

/**
 * Closes a turn, recording how it ended; a stop the reader asked for is not an error. Its thread merges into the
 * conversation whether or not it succeeded. An interrupted turn answering a queued message stays open: its process
 * redelivers the message after a restart, or closes the turn when it acks the message after a stop.
 */
export const endTurn = (
  feed: Feed.Feed,
  turn: Trajectory.ThreadId,
  exit: Exit.Exit<unknown, unknown>,
  { source }: { source?: TurnSource } = {},
): Effect.Effect<void, never, Database.Service> => {
  const interruptedExit = Exit.isFailure(exit) && Cause.hasInterrupts(exit.cause);
  if (interruptedExit && source && 'message' in source) {
    return Effect.void;
  }
  return append(feed, [
    interruptedExit
      ? interrupted(turn)
      : Trajectory.make({
          payload: Exit.isSuccess(exit)
            ? { _tag: 'turnEnd', finishReason: 'stop' }
            : { _tag: 'turnEnd', finishReason: 'error', error: Cause.pretty(exit.cause) },
          sender: { role: 'assistant' },
          thread: turn,
        }),
  ]);
};

/**
 * Runs `body` as one turn of the conversation: opens it, puts `prompt` in (see {@link promptEvents}), hands `body`
 * an appender that writes into the turn's thread, and closes it however `body` ends. For turn producers that do not
 * go through `AiSession`.
 */
export const turn = Effect.fnUntraced(function* <A, E, R>(
  feed: Feed.Feed,
  {
    prompt,
    source,
    model,
    thread,
  }: {
    prompt: Message.Message;
    source?: TurnSource;
    model?: Trajectory.TurnBegin['model'];
    /** The light thread the turn runs in; absent for main. */
    thread?: Trajectory.ThreadId;
  },
  body: (
    append: (
      messages: readonly Message.Message[],
      options?: { /** Queued prompts the turn took up while it ran. */ steered?: ReadonlySet<Trajectory.EventId> },
    ) => Effect.Effect<void, never, Database.Service>,
    turn: Trajectory.ThreadId,
  ) => Effect.Effect<A, E, R>,
): Effect.fn.Return<A, E, R | Database.Service> {
  const resumed = yield* resumeInterrupted(feed, source);
  const posted = yield* postPrompt(feed, prompt, source, { resumed });
  const begin = yield* beginTurn(feed, { model, thread });
  yield* append(feed, promptEvents(prompt, begin, posted, { resumed }));
  // A user message the turn writes is a note from the system, not a prompt: one recorded as a prompt this open turn
  // consumed would read as owed a reply, and the lane scheduler would answer it in a thread of its own.
  const write = (
    messages: readonly Message.Message[],
    { steered }: { steered?: ReadonlySet<Trajectory.EventId> } = {},
  ) =>
    append(
      feed,
      messages.map((message) =>
        steered?.has(message.id)
          ? consume(message.id, begin)
          : promptMessage(message, begin, message.sender.role === 'user' ? SYSTEM : undefined),
      ),
    );
  return yield* body(write, begin).pipe(Effect.onExit((exit) => endTurn(feed, begin, exit, { source: posted })));
});
