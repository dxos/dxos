//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as HashMap from 'effect/HashMap';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as SchemaTransformation from 'effect/SchemaTransformation';

import { Feed, type Obj, type Ref } from '@dxos/echo';
import { ContentBlock } from '@dxos/types';

import * as Trajectory from './Trajectory.ts';
import * as Transcript from './Transcript.ts';

/**
 * A left fold over events in feed order; every view of a trajectory is one of these, so state after `n + k` events
 * is `step` applied `k` times to the state after `n`, and a reader never has to start from the first event.
 */
export interface Reducer<S> {
  readonly initial: S;
  readonly step: (state: S, event: Trajectory.Event) => S;
  /**
   * Folds a batch at once, equal to stepping each event; lets a reducer copy its state once per batch rather than once
   * per event, which keeps a long fold linear. The state passed in is never modified.
   */
  readonly fold?: (state: S, events: readonly Trajectory.Event[]) => S;
}

/**
 * Reducer state after the event `head`; a cache that is always safe to drop, since replaying from the start
 * rebuilds it exactly.
 */
export type Checkpoint<S> = {
  readonly state: S;
  readonly head?: Trajectory.EventId;
  /** Events folded so far. */
  readonly count: number;
};

/**
 * Folds `events` (the tail after `from.head`) onto a checkpoint, or onto the initial state.
 * Fold in local order (`Feed.getLocalCursor`): it never changes under a reader, so a checkpoint stays valid as sync
 * repositions the feed.
 */
export const run = <S>(
  reducer: Reducer<S>,
  events: Iterable<Trajectory.Event>,
  from?: Checkpoint<S>,
): Checkpoint<S> => {
  const batch = [...events];
  const initial = from?.state ?? reducer.initial;
  const state = reducer.fold
    ? reducer.fold(initial, batch)
    : batch.reduce((next, event) => reducer.step(next, event), initial);
  return { state, head: batch.at(-1)?.id ?? from?.head, count: (from?.count ?? 0) + batch.length };
};

//
// Session state: what the agent process needs to decide its next step.
//

export type Alarm = { readonly id: Trajectory.EventId; readonly wakeAt: number; readonly message?: string };

export type BackgroundTool = { readonly toolCallId: string; readonly pid?: string };

export type ThreadStatus = 'open' | 'merged' | Trajectory.ThreadStatus;

export type ThreadInfo = {
  readonly id: Trajectory.ThreadId;
  readonly mode: Trajectory.ThreadMode;
  readonly status: ThreadStatus;
};

type SkillRef = Trajectory.ContextBind['skills'][number];
type ObjectRef = Trajectory.ContextBind['objects'][number];

export type SessionState = {
  /** User messages no `promptConsume` or `promptCancel` has named yet, oldest first. */
  readonly queue: readonly Trajectory.EventId[];
  readonly alarms: readonly Alarm[];
  readonly skills: readonly SkillRef[];
  readonly objects: readonly ObjectRef[];
  readonly background: readonly BackgroundTool[];
  readonly threads: readonly ThreadInfo[];
  readonly model?: Trajectory.ModelChange['model'];
  /** `turnBegin`s of turns that have not ended; more than one when several writers run turns at once. */
  readonly turns: readonly Trajectory.ThreadId[];
  /**
   * `promptConsume`s and `promptCancel`s whose message was no longer queued, because another writer consumed or
   * cancelled it first; a harness claims a message by writing its consume and runs only if that consume is not listed
   * here.
   */
  readonly rejected: readonly Trajectory.EventId[];
  /** Alarms fired since the last prompt a person typed: the count a harness caps self-wakes at. */
  readonly selfWakes: number;
};

/** Whether a message is a prompt a person typed, which ends a run of self-wakes. */
const isTypedPrompt = (event: Trajectory.Event, payload: Trajectory.Message): boolean =>
  event.sender.role === 'user' &&
  payload.blocks.some((block) => block._tag === 'text' && block.disposition !== 'synthetic');

const bind = <T extends { uri: string }>(current: readonly T[], added: readonly T[]): readonly T[] =>
  added.reduce<readonly T[]>(
    (refs, ref) => (refs.some((existing) => existing.uri === ref.uri) ? refs : [...refs, ref]),
    current,
  );

const unbind = <T extends { uri: string }>(current: readonly T[], removed: readonly T[]): readonly T[] =>
  current.filter((ref) => !removed.some((other) => other.uri === ref.uri));

const threadOf = Trajectory.threadOf;

/** `ids` with the thread an opener opens; an opener not yet on a branch (unwritten) opens nothing. */
const withThread = (ids: readonly Trajectory.ThreadId[], id: Trajectory.ThreadId | undefined) =>
  id === undefined ? ids : [...ids, id];

const withOpened = (state: SessionState, id: Trajectory.ThreadId | undefined, mode: Trajectory.ThreadMode) =>
  id === undefined ? state : { ...state, threads: [...state.threads, { id, mode, status: 'open' as const }] };

const setThreadStatus = (threads: readonly ThreadInfo[], id: Trajectory.ThreadId | undefined, status: ThreadStatus) =>
  threads.map((thread) => (thread.id === id ? { ...thread, status } : thread));

const sessionFold: Reducer<SessionState> = {
  initial: {
    queue: [],
    alarms: [],
    skills: [],
    objects: [],
    background: [],
    threads: [],
    turns: [],
    rejected: [],
    selfWakes: 0,
  },
  step: (state, event) => {
    const payload = event.payload;
    switch (payload._tag) {
      case 'message':
        return event.sender.role === 'user'
          ? {
              ...state,
              queue: [...state.queue, event.id],
              selfWakes: isTypedPrompt(event, payload) ? 0 : state.selfWakes,
            }
          : state;
      case 'promptConsume':
      case 'promptCancel':
        return state.queue.includes(payload.message)
          ? { ...state, queue: state.queue.filter((id) => id !== payload.message) }
          : { ...state, rejected: [...state.rejected, event.id] };
      case 'turnBegin':
        return {
          ...state,
          turns: withThread(state.turns, threadOf(event)),
          model: payload.model ?? state.model,
        };
      case 'turnEnd':
        return { ...state, turns: state.turns.filter((id) => id !== threadOf(event)) };
      case 'modelChange':
        return { ...state, model: payload.model };
      case 'contextBind':
        return { ...state, skills: bind(state.skills, payload.skills), objects: bind(state.objects, payload.objects) };
      case 'contextUnbind':
        return {
          ...state,
          skills: unbind(state.skills, payload.skills),
          objects: unbind(state.objects, payload.objects),
        };
      case 'alarmSet':
        return {
          ...state,
          alarms: [...state.alarms, { id: event.id, wakeAt: payload.wakeAt, message: payload.message }],
        };
      case 'alarmCancel':
        return { ...state, alarms: state.alarms.filter((alarm) => alarm.id !== payload.alarm) };
      case 'alarmFire':
        return {
          ...state,
          alarms: state.alarms.filter((alarm) => alarm.id !== payload.alarm),
          selfWakes: state.selfWakes + 1,
        };
      case 'toolBackground':
        return { ...state, background: [...state.background, { toolCallId: payload.toolCallId, pid: payload.pid }] };
      case 'toolDeliver':
        return { ...state, background: state.background.filter((tool) => tool.toolCallId !== payload.toolCallId) };
      case 'threadOpen':
        return withOpened(state, threadOf(event), payload.mode);
      case 'threadMerge':
        return { ...state, threads: setThreadStatus(state.threads, threadOf(event), 'merged') };
      case 'threadClose':
        return { ...state, threads: setThreadStatus(state.threads, threadOf(event), payload.status) };
      default:
        return state;
    }
  },
};

//
// Thread view: what the UI renders.
//

/** `rewound`: discarded by a rewind; kept so a reader can tell a message it already showed from a new one. */
export type ItemStatus = 'queued' | 'consumed' | 'cancelled' | 'sent' | 'rewound';

export type ThreadItem = {
  readonly id: Trajectory.EventId;
  readonly sender: Trajectory.Sender;
  readonly blocks: readonly ContentBlock.Any[];
  readonly created: string;
  /** Thread the message was written in; absent for the main thread. */
  readonly thread?: Trajectory.ThreadId;
  /** The lane the message belongs to: the top-level thread or turn its thread nests in; absent outside any. */
  readonly lane?: Trajectory.ThreadId;
  /** The feed block the message was read from, whose actor wrote it; absent until the store has echoed it. */
  readonly block?: Feed.BlockId;
  readonly status: ItemStatus;
};

export type LaneStatus = 'running' | 'waiting' | 'done' | 'failed';

/**
 * One top-level unit of work: a light (or other) thread opened on main, or a turn that runs on main. Several lanes
 * running at once are what the chat shows side by side.
 */
export type Lane = {
  readonly id: Trajectory.ThreadId;
  readonly kind: 'turn' | Trajectory.ThreadMode;
  readonly status: LaneStatus;
  readonly owner: Trajectory.Sender;
  readonly created: string;
  readonly purpose?: string;
  /** The lane this one is waiting for (`threadWait`). */
  readonly waitingOn?: Trajectory.ThreadId;
  /** Whether another lane was running at some point while this one was. */
  readonly overlapped?: boolean;
  /** The lanes that were running when this one opened. */
  readonly beside?: readonly Trajectory.ThreadId[];
  /**
   * Whether a newer lane of the same owner opened while this one ran: the reader moved on to the newer request, so
   * this one works in the background from then on. Another owner's lane does not background it; agents talking to the
   * reader at once stay side by side. A delegated subagent (a `fresh` thread on main) is in the background from the
   * start.
   */
  readonly backgrounded?: boolean;
  /** A fork's fork point: the message of main it forks at. */
  readonly from?: Trajectory.EventId;
  /** How a person merged a fork into main: its whole work (`raw`), or its conclusion (`summary`). */
  readonly merged?: Trajectory.MergeMode;
};

export type ThreadView = {
  readonly items: readonly ThreadItem[];
  /** In the order they opened. */
  readonly lanes: readonly Lane[];
  /** The lane of every thread and turn opened so far. */
  readonly laneOf: Readonly<Record<Trajectory.ThreadId, Trajectory.ThreadId>>;
};

/** `blocks` with the request the resolution answers settled; a request already settled keeps its first answer. */
const resolveRequest = (
  blocks: readonly ContentBlock.Any[],
  { requestId, resolution }: Trajectory.RequestResolve,
): readonly ContentBlock.Any[] =>
  blocks.map((block) =>
    block._tag === 'request' && block.requestId === requestId && block.resolution === undefined
      ? { ...block, resolution }
      : block,
  );

type MutableView = {
  items: ThreadItem[];
  lanes: Lane[];
  laneOf: Record<Trajectory.ThreadId, Trajectory.ThreadId>;
  /** Where each lane is in `lanes`: every turn is a lane, so a search per update would make a fold quadratic. */
  laneIndex: Map<Trajectory.ThreadId, number>;
  /** The lanes still running or waiting, so opening a lane does not scan every lane. */
  running: Set<Trajectory.ThreadId>;
};

const isRunning = (lane: Lane) => lane.status === 'running' || lane.status === 'waiting';

const updateLane = (view: MutableView, id: Trajectory.ThreadId | undefined, update: (lane: Lane) => Lane): boolean => {
  const index = id === undefined ? undefined : view.laneIndex.get(id);
  if (index === undefined) {
    return false;
  }
  const lane = update(view.lanes[index]);
  view.lanes[index] = lane;
  if (isRunning(lane)) {
    view.running.add(lane.id);
  } else {
    view.running.delete(lane.id);
  }
  return true;
};

/** Records a thread or turn opening: a lane of its own on main, or a member of its parent's lane. */
const openLane = (
  view: MutableView,
  event: Trajectory.Event,
  parent: Trajectory.ThreadId | undefined,
  lane: Omit<Lane, 'id' | 'status' | 'owner' | 'created'>,
): boolean => {
  const id = threadOf(event);
  if (id === undefined) {
    return false;
  }
  if (parent !== undefined) {
    const parentLane = view.laneOf[parent];
    if (parentLane !== undefined) {
      view.laneOf[id] = parentLane;
      // A lane that runs another turn (after a wait, or for a queued prompt) is running again.
      updateLane(view, parentLane, (existing) => ({ ...existing, status: 'running', waitingOn: undefined }));
    }
    return parentLane !== undefined;
  }
  // A fork runs apart from main, so it neither overlaps the lanes on main nor sends them to the background.
  // In the order they opened: the set's own order differs once a view is resumed from a checkpoint.
  const running = (lane.kind === 'fork' ? [] : [...view.running])
    .flatMap((id) => view.laneIndex.get(id) ?? [])
    .sort((left, right) => left - right)
    .map((index) => view.lanes[index]);
  for (const other of running) {
    const sameOwner = other.owner.name === event.sender.name;
    updateLane(view, other.id, (existing) => ({
      ...existing,
      overlapped: true,
      ...(sameOwner ? { backgrounded: true } : {}),
    }));
  }
  view.laneOf[id] = id;
  view.laneIndex.set(id, view.lanes.length);
  view.running.add(id);
  view.lanes.push({
    id,
    status: 'running',
    owner: event.sender,
    created: event.created,
    ...lane,
    ...(running.length > 0 ? { overlapped: true, beside: running.map((other) => other.id) } : {}),
    // A fresh thread on main is a delegated subagent: the reader never asked it anything, so it works out of view.
    ...(lane.kind === 'fresh' ? { backgrounded: true } : {}),
  });
  return true;
};

const laneOfThread = (view: MutableView, thread: Trajectory.ThreadId | undefined) =>
  thread === undefined ? undefined : view.laneOf[thread];

const blockOf = (event: Trajectory.Event): Pick<ThreadItem, 'block'> => {
  const block = Feed.getBlockId(event);
  return block === undefined ? {} : { block };
};

/** Applies one event to the view, in place; `false` when the event leaves the view as it was. */
const applyThread = (view: MutableView, event: Trajectory.Event): boolean => {
  const items = view.items;
  const payload = event.payload;
  switch (payload._tag) {
    case 'message': {
      const lane = laneOfThread(view, threadOf(event));
      items.push({
        id: event.id,
        sender: event.sender,
        blocks: payload.blocks,
        created: event.created,
        thread: threadOf(event),
        ...(lane !== undefined ? { lane } : {}),
        ...blockOf(event),
        status: event.sender.role === 'user' ? 'queued' : 'sent',
      });
      // A message after a wait means the lane is working again.
      updateLane(view, lane, (existing) =>
        existing.status === 'waiting' ? { ...existing, status: 'running', waitingOn: undefined } : existing,
      );
      return true;
    }
    case 'turnBegin':
      return openLane(view, event, payload.from?.thread, { kind: 'turn' });
    case 'threadOpen':
      return openLane(view, event, payload.from?.feed ? undefined : payload.from?.thread, {
        kind: payload.mode,
        ...(payload.mode === 'fork' && payload.from !== undefined ? { from: payload.from.event } : {}),
        ...(payload.purpose !== undefined ? { purpose: payload.purpose } : {}),
      });
    case 'turnEnd': {
      // A turn that is its own lane ends it; a turn inside a thread leaves the thread to its merge or close, except
      // in a fork, which rests between its turns because nothing merges it on its own.
      const turn = threadOf(event);
      const lane = laneOfThread(view, turn);
      const laneIndex = lane === undefined ? undefined : view.laneIndex.get(lane);
      if (turn !== undefined && lane !== turn && laneIndex !== undefined && view.lanes[laneIndex].kind === 'fork') {
        return updateLane(view, lane, (existing) => ({ ...existing, status: 'done', waitingOn: undefined }));
      }
      return turn !== undefined && view.laneOf[turn] === turn
        ? updateLane(view, turn, (lane) => ({
            ...lane,
            status: payload.finishReason === 'error' ? 'failed' : 'done',
            waitingOn: undefined,
          }))
        : false;
    }
    case 'threadMerge': {
      const thread = threadOf(event);
      const index = thread === undefined ? undefined : view.laneIndex.get(thread);
      if (thread === undefined || index === undefined || view.lanes[index].kind !== 'fork') {
        return thread !== undefined && view.laneOf[thread] === thread
          ? updateLane(view, thread, (lane) => ({ ...lane, status: 'done', waitingOn: undefined }))
          : false;
      }
      // A fork joins main only when a person merges it, so main shows the merge: its conclusion as one message.
      const fork = view.lanes[index];
      if (payload.mode === 'summary') {
        items.push({
          id: event.id,
          sender: { role: 'assistant', name: fork.purpose ?? 'fork' },
          blocks: payload.summary ?? [],
          created: event.created,
          ...blockOf(event),
          status: 'sent',
        });
      }
      return updateLane(view, thread, (lane) => ({
        ...lane,
        status: 'done',
        merged: payload.mode,
        waitingOn: undefined,
      }));
    }
    case 'threadClose': {
      const failed = payload.status !== 'completed';
      const thread = threadOf(event);
      return thread !== undefined && view.laneOf[thread] === thread
        ? updateLane(view, thread, (lane) => ({
            ...lane,
            status: failed ? 'failed' : 'done',
            waitingOn: undefined,
          }))
        : false;
    }
    case 'threadWait':
      return updateLane(view, laneOfThread(view, threadOf(event)), (lane) => ({
        ...lane,
        status: 'waiting',
        waitingOn: view.laneOf[payload.on] ?? payload.on,
      }));
    case 'promptConsume': {
      // A second consume of the same message lost the claim, so the message stays where the first one put it.
      const index = items.findLastIndex((item) => item.id === payload.message && item.status === 'queued');
      if (index === -1) {
        return false;
      }
      const [item] = items.splice(index, 1);
      const lane = laneOfThread(view, threadOf(event));
      items.push({ ...item, thread: threadOf(event), ...(lane !== undefined ? { lane } : {}), status: 'consumed' });
      return true;
    }
    case 'compact': {
      // Nothing the reader sees goes away: the summary shows where the model's view of the conversation was cut.
      const lane = laneOfThread(view, threadOf(event));
      items.push({
        id: event.id,
        sender: event.sender,
        blocks: payload.summary,
        created: event.created,
        ...(threadOf(event) !== undefined ? { thread: threadOf(event) } : {}),
        ...(lane !== undefined ? { lane } : {}),
        ...blockOf(event),
        status: 'sent',
      });
      return true;
    }
    case 'requestResolve': {
      const index = items.findLastIndex((item) => item.id === payload.message);
      if (index === -1) {
        return false;
      }
      items[index] = { ...items[index], blocks: resolveRequest(items[index].blocks, payload) };
      return true;
    }
    case 'rewind': {
      const from = threadOf(event) === undefined ? items.findIndex((item) => item.id === payload.from) : -1;
      for (let index = Math.max(from, 0); from !== -1 && index < items.length; index++) {
        if (items[index].status !== 'queued') {
          items[index] = { ...items[index], status: 'rewound' };
        }
      }
      return from !== -1;
    }
    case 'promptCancel': {
      const index = items.findLastIndex((item) => item.id === payload.message && item.status === 'queued');
      if (index === -1) {
        return false;
      }
      items[index] = { ...items[index], status: 'cancelled' };
      return true;
    }
    default:
      return false;
  }
};

/**
 * Every message, including turn threads still streaming; a user message moves to where it is consumed, the position
 * the model sees it at, and joins the consuming turn's thread. A consume or cancel whose message lies outside the loaded window is ignored, so the UI can
 * fold just the tail of a long conversation.
 */
const foldThread = (state: ThreadView, events: readonly Trajectory.Event[]): ThreadView => {
  const view: MutableView = {
    items: [...state.items],
    lanes: [...state.lanes],
    laneOf: { ...state.laneOf },
    laneIndex: new Map(state.lanes.map((lane, index) => [lane.id, index])),
    running: new Set(state.lanes.filter(isRunning).map((lane) => lane.id)),
  };
  let changed = false;
  for (const event of events) {
    changed = applyThread(view, event) || changed;
  }
  return changed ? { items: view.items, lanes: view.lanes, laneOf: view.laneOf } : state;
};

const threadFold: Reducer<ThreadView> = {
  initial: { items: [], lanes: [], laneOf: {} },
  step: (state, event) => foldThread(state, [event]),
  fold: foldThread,
};

//
// Prompt: what the session process sends to the model.
//

export type PromptEntry = {
  readonly role: Trajectory.Role;
  /** The sender's name, which lets the model tell several people (or sources) apart. */
  readonly name?: string;
  readonly blocks: readonly ContentBlock.Any[];
  /** Events this entry was built from, so a later `compact` can find its range. */
  readonly source: readonly Trajectory.EventId[];
  /** Feed position of the event that placed the entry in its current buffer. */
  readonly at: number;
  /** A light thread's snapshot of the threads running beside it; dropped when the thread merges. */
  readonly ephemeral?: boolean;
};

/**
 * Entries written in an open thread or turn, merged into `parent` (absent: main) when it ends.
 */
export type ThreadBuffer = {
  readonly parent?: Trajectory.ThreadId;
  /** How the thread opened; absent for a turn. The session engine's merge policy is per mode. */
  readonly mode?: Trajectory.ThreadMode;
  /** A fresh thread's prompt is its own entries only; a fork's starts with its parent's. */
  readonly fresh: boolean;
  /**
   * Feed position of the last event the thread saw when it opened (its `from.event`); parent entries placed later
   * were written concurrently and are not in its prompt.
   */
  readonly seen: number;
  /** Merged or closed while a child was still open; kept, frozen, so the child's prompt does not change under it. */
  readonly closed?: boolean;
  /** Title and owner a light thread's siblings see it by. */
  readonly purpose?: string;
  readonly owner?: string;
  readonly entries: readonly PromptEntry[];
};

/** A `compact` event: the summary shown to the model in place of the entries from event `from` through event `to`. */
export type Compaction = Pick<Trajectory.Compact, 'from' | 'to' | 'summary'> & { readonly id: Trajectory.EventId };

export type PromptState = {
  /** The main thread's entries, whole; only appended to. {@link promptFor} puts the summaries in place. */
  readonly entries: readonly PromptEntry[];
  /**
   * The summaries written so far, in every thread. Kept beside the entries they stand for, so a rewind, a fork point
   * and a thread that saw only part of what one covers still have the entries themselves.
   */
  readonly compactions: readonly Compaction[];
  /** User messages waiting for a `promptConsume`. */
  readonly held: Readonly<Record<Trajectory.EventId, PromptEntry>>;
  readonly threads: Readonly<Record<Trajectory.ThreadId, ThreadBuffer>>;
  /** Events folded so far, which is the feed position of the next one. */
  readonly position: number;
  /** Feed position of every folded event, to resolve a `from.event`; persistent, since a copy per event is quadratic. */
  readonly positions: HashMap.HashMap<Trajectory.EventId, number>;
  /**
   * Threads and turns that merged into a parent holding entries they never saw, with those entries' source events.
   * The merge still happens; whether to accept, re-run or correct is the harness's call.
   */
  readonly stale: Readonly<Record<Trajectory.ThreadId, readonly Trajectory.EventId[]>>;
  /** Conversation this feed continues (`fork`); its prompt up to `origin.event` precedes `entries`. */
  readonly origin?: Trajectory.ThreadOrigin;
};

const omit = <V>(record: Readonly<Record<string, V>>, key: string): Readonly<Record<string, V>> =>
  Object.fromEntries(Object.entries(record).filter(([other]) => other !== key));

/**
 * Entry arrays the running `fold` created, which nothing outside it holds yet, so it may push to them instead of
 * copying; `undefined` outside a fold, where every append copies.
 */
let owned: WeakMap<readonly PromptEntry[], PromptEntry[]> | undefined;

const grow = (entries: readonly PromptEntry[], entry: PromptEntry): readonly PromptEntry[] => {
  const mutable = owned?.get(entries);
  if (mutable) {
    mutable.push(entry);
    return mutable;
  }
  const copy = [...entries, entry];
  owned?.set(copy, copy);
  return copy;
};

const append = (
  state: PromptState,
  threadId: Trajectory.ThreadId | undefined,
  placed: Omit<PromptEntry, 'at'>,
): PromptState => {
  const entry: PromptEntry = { ...placed, at: state.position };
  if (threadId === undefined) {
    return { ...state, entries: grow(state.entries, entry) };
  }

  const buffer = state.threads[threadId] ?? { fresh: false, seen: state.position, entries: [] };
  return { ...state, threads: { ...state.threads, [threadId]: { ...buffer, entries: grow(buffer.entries, entry) } } };
};

/**
 * Closes a thread, appending `entries` to its parent; a parent that has already ended stands in for main.
 * A fresh thread never saw its parent, so only a fork or turn can be stale.
 */
const mergeInto = (state: PromptState, threadId: Trajectory.ThreadId, entries: readonly Omit<PromptEntry, 'at'>[]) => {
  const buffer = live(state, threadId);
  const parent = buffer?.parent;
  const target = parent !== undefined && live(state, parent) ? parent : undefined;
  const unseen = buffer && !buffer.fresh ? placedAfter(entriesFor(state, target), buffer.seen) : [];
  return entries
    .filter((entry) => !entry.ephemeral)
    .reduce<PromptState>((next, entry) => append(next, target, entry), {
      ...state,
      threads: end(state.threads, threadId),
      stale: unseen.length > 0 ? { ...state.stale, [threadId]: unseen } : state.stale,
    });
};

/**
 * Source events of the entries placed after `position`. Entries are in placement order, so the scan stops at the first
 * one placed at or before it.
 */
const placedAfter = (entries: readonly PromptEntry[], position: number): Trajectory.EventId[] => {
  let first = entries.length;
  while (first > 0 && entries[first - 1].at > position) {
    first--;
  }
  return entries.slice(first).flatMap((entry) => entry.source);
};

/** A thread that is open and has not been merged or closed. */
const live = (state: PromptState, id: Trajectory.ThreadId) => {
  const buffer = state.threads[id];
  return buffer && !buffer.closed ? buffer : undefined;
};

/**
 * Removes an ended thread, or freezes it while a child still builds on it; a frozen parent goes once its last child
 * has ended.
 */
const end = (threads: PromptState['threads'], id: Trajectory.ThreadId): PromptState['threads'] => {
  const buffer = threads[id];
  if (!buffer) {
    return threads;
  }

  if (Object.values(threads).some((other) => other.parent === id)) {
    return { ...threads, [id]: { ...buffer, closed: true } };
  }

  const rest = omit(threads, id);
  const parent = buffer.parent === undefined ? undefined : rest[buffer.parent];
  return buffer.parent !== undefined && parent?.closed ? end(rest, buffer.parent) : rest;
};

/**
 * Feed position a thread with this origin saw up to; an origin this log does not hold (it cannot precede the
 * opener in local order) falls back to everything before the opener.
 */
const seenAt = (state: PromptState, origin?: Trajectory.ThreadOrigin) =>
  origin && !origin.feed
    ? Option.getOrElse(HashMap.get(state.positions, origin.event), () => state.position)
    : state.position;

/**
 * What a fork sees: main as it stood once the message it forks at was in it. A message a turn wrote joins main when
 * the turn ends, after the message itself, so the fork sees up to where the message was placed.
 */
const forkSeen = (state: PromptState, from: Trajectory.ThreadOrigin | undefined): number => {
  const seen = seenAt(state, from);
  const placed = from === undefined ? undefined : state.entries.find((entry) => entry.source.includes(from.event));
  return placed === undefined ? seen : Math.max(seen, placed.at);
};

const open = (state: PromptState, id: Trajectory.ThreadId | undefined, buffer: ThreadBuffer): PromptState =>
  id === undefined ? state : { ...state, threads: { ...state.threads, [id]: buffer } };

/**
 * The prompt a turn in `thread` sends: its own entries after its parents', back to main, unless a fresh thread
 * cuts the chain, with the summaries in place of what they cover.
 */
export const promptFor = (state: PromptState, thread?: Trajectory.ThreadId): readonly PromptEntry[] =>
  compactEntries(entriesFor(state, thread), state.compactions);

/** `entries` with each summary in place of the entries it covers (see {@link compacted}). */
export const compactEntries = (
  entries: readonly PromptEntry[],
  compactions: readonly Compaction[],
): readonly PromptEntry[] =>
  compacted(entries, compactions, {
    idsOf: (entry) => entry.source,
    replace: ({ id, summary }, replaced): PromptEntry => ({
      role: 'event',
      blocks: toPromptBlocks(summary),
      source: [id, ...replaced.flatMap((entry) => entry.source)],
      at: replaced[0].at,
    }),
  });

const SUMMARY_INTRO =
  'The conversation up to here was too long for the context window. This summary stands for the messages it ' +
  'replaced, which you cannot see any more:';

/** The blocks of a `compact` event as the model reads them: context the system wrote, neither a reply nor a prompt. */
export const toPromptBlocks = (summary: readonly ContentBlock.Any[]): ContentBlock.Any[] =>
  summary.map((block) =>
    block._tag === 'summary'
      ? {
          _tag: 'text',
          text: `${SUMMARY_INTRO}\n\n<summary>\n${block.content}\n</summary>`,
          disposition: 'synthetic',
        }
      : block,
  );

/** Whether a prompt's block is one {@link toPromptBlocks} made of a summary. */
export const isSummaryText = (block: ContentBlock.Any): boolean =>
  block._tag === 'text' && block.disposition === 'synthetic' && block.text.startsWith(SUMMARY_INTRO);

/**
 * Puts each summary in place of the items it covers. One applies only where `items` hold its whole range: a reader that
 * saw part of it keeps the items themselves. Of two where one covers all of the other, the wider stands, whichever was
 * written first; of two that only overlap, the first. So two writers that summarize the same history at once lose nothing.
 */
export const compacted = <T>(
  items: readonly T[],
  compactions: readonly Compaction[],
  {
    idsOf,
    replace,
  }: {
    /** The events an item stands for, by which a range names it. */
    idsOf: (item: T) => readonly Trajectory.EventId[];
    /** The item a summary becomes, given those it stands for. */
    replace: (compaction: Compaction, replaced: readonly T[]) => T;
  },
): readonly T[] => {
  if (compactions.length === 0) {
    return items;
  }
  type Placed = { readonly item: T; readonly covers: readonly T[] };
  const indexOf = (covers: readonly T[], event: Trajectory.EventId) =>
    covers.findIndex((item) => idsOf(item).includes(event));
  const placed = resolveRanges(compactions).reduce<readonly Placed[]>(
    (current, { compaction, from, to }) => {
      const first = current.findIndex(({ covers }) => indexOf(covers, from) !== -1);
      const last = current.findLastIndex(({ covers }) => indexOf(covers, to) !== -1);
      if (first === -1 || last === -1 || first > last) {
        return current;
      }
      // A range that starts or ends within another summary's did not read all that summary stands for.
      const end = current[last].covers;
      if (indexOf(current[first].covers, from) !== 0 || indexOf(end, to) !== end.length - 1) {
        return current;
      }
      const covers = current.slice(first, last + 1).flatMap((entry) => entry.covers);
      return [...current.slice(0, first), { item: replace(compaction, covers), covers }, ...current.slice(last + 1)];
    },
    items.map((item) => ({ item, covers: [item] })),
  );
  return placed.map(({ item }) => item);
};

/** Each compaction with its range in the events it covers: an end that names an earlier summary means that summary's. */
const resolveRanges = (compactions: readonly Compaction[]) => {
  const ranges = new Map<Trajectory.EventId, { from: Trajectory.EventId; to: Trajectory.EventId }>();
  return compactions.map((compaction) => {
    const from = ranges.get(compaction.from)?.from ?? compaction.from;
    const to = ranges.get(compaction.to)?.to ?? compaction.to;
    ranges.set(compaction.id, { from, to });
    return { compaction, from, to };
  });
};

/** The entries {@link promptFor} shows a thread, before any summary takes the place of some. */
export const entriesFor = (state: PromptState, thread?: Trajectory.ThreadId): readonly PromptEntry[] => {
  const buffer = thread === undefined ? undefined : state.threads[thread];
  if (!buffer) {
    return state.entries;
  }

  return buffer.fresh
    ? buffer.entries
    : [...entriesFor(state, buffer.parent).filter((entry) => entry.at <= buffer.seen), ...buffer.entries];
};

/**
 * A thread's own entries and those of its open children, as a sibling sees them: placed at or before `seen`, in
 * placement order.
 */
const workOf = (state: PromptState, id: Trajectory.ThreadId, seen: number): PromptEntry[] => {
  const own = compactEntries(
    (state.threads[id]?.entries ?? []).filter((entry) => entry.at <= seen),
    state.compactions,
  );
  const children = Object.entries(state.threads).flatMap(([childId, buffer]) =>
    buffer.parent === id ? workOf(state, Trajectory.ThreadId.make(childId), seen) : [],
  );
  return [...own, ...children]
    .filter((entry) => entry.at <= seen && !entry.ephemeral)
    .sort((left, right) => left.at - right.at);
};

/** A turn's title when it has none of its own: the start of the request it answers. */
const titleOf = (entries: readonly PromptEntry[]): string | undefined => {
  const request = entries
    .find((entry) => entry.role === 'user')
    ?.blocks.flatMap((block) => (block._tag === 'text' ? [block.text] : []))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return request ? (request.length > 80 ? `${request.slice(0, 79)}…` : request) : undefined;
};

/**
 * Opens a light thread: a fork of main that starts with one entry holding the transcript of each running sibling.
 */
const openLight = (state: PromptState, event: Trajectory.Event, payload: Trajectory.ThreadOpen): PromptState => {
  const id = threadOf(event);
  if (id === undefined) {
    return state;
  }
  const seen = seenAt(state, payload.from);
  const siblings = (payload.siblings ?? []).flatMap((id): Transcript.Thread[] => {
    const buffer = state.threads[id];
    if (!buffer) {
      return [];
    }
    const entries = workOf(state, id, seen);
    return [{ id, purpose: buffer.purpose ?? titleOf(entries), owner: buffer.owner, status: 'running', entries }];
  });
  const entries: PromptEntry[] =
    siblings.length > 0
      ? [
          {
            role: 'event',
            name: 'threads',
            // Synthetic, as the system wrote it: it is context for the thread's prompt, not a prompt of its own.
            blocks: [{ _tag: 'text', text: Transcript.snapshot(siblings, id), disposition: 'synthetic' }],
            source: [event.id],
            at: state.position,
            ephemeral: true,
          },
        ]
      : [];
  return open(state, id, {
    mode: 'light',
    fresh: false,
    seen,
    purpose: payload.purpose,
    owner: event.sender.name,
    entries,
  });
};

/**
 * Records a summary whose range lies within main, or within one thread. Across the two it could come to cover another
 * thread's work, which may join main between them; a range in the conversation this feed continues is not held here to
 * check.
 */
const compact = (state: PromptState, compaction: Compaction): PromptState => {
  const compactions = [...state.compactions, compaction];
  const { from, to } = resolveRanges(compactions)[state.compactions.length];
  // Whether a wider summary takes its place in main does not matter: a thread that saw less may still need it.
  const placed = [state.entries, ...Object.values(state.threads).map((buffer) => buffer.entries)].some((entries) => {
    const first = entries.findIndex((entry) => entry.source.includes(from));
    return first !== -1 && first <= entries.findLastIndex((entry) => entry.source.includes(to));
  });
  const elsewhere =
    state.origin !== undefined && !HashMap.has(state.positions, from) && !HashMap.has(state.positions, to);
  return placed || elsewhere ? { ...state, compactions } : state;
};

/**
 * Builds the model prompt. Apart from `compact` and `rewind`, every event leaves the prompt a prefix of what it was,
 * which is what keeps the provider's prompt cache valid from one request to the next.
 */
const stepPrompt = (state: PromptState, event: Trajectory.Event): PromptState => {
  const next = place(state, event);
  return { ...next, position: state.position + 1, positions: HashMap.set(next.positions, event.id, state.position) };
};

const promptFold: Reducer<PromptState> = {
  initial: { entries: [], compactions: [], held: {}, threads: {}, position: 0, positions: HashMap.empty(), stale: {} },
  step: stepPrompt,
  fold: (state, events) => {
    owned = new WeakMap();
    try {
      return events.reduce(stepPrompt, state);
    } finally {
      owned = undefined;
    }
  },
};

const place = (state: PromptState, event: Trajectory.Event): PromptState => {
  const payload = event.payload;
  switch (payload._tag) {
    case 'message': {
      const entry: PromptEntry = {
        role: event.sender.role,
        ...(event.sender.name !== undefined ? { name: event.sender.name } : {}),
        blocks: payload.blocks,
        source: [event.id],
        at: state.position,
      };
      return event.sender.role === 'user'
        ? { ...state, held: { ...state.held, [event.id]: entry } }
        : append(state, threadOf(event), entry);
    }
    case 'promptConsume': {
      const entry = state.held[payload.message];
      if (!entry) {
        return state;
      }

      return append({ ...state, held: omit(state.held, payload.message) }, threadOf(event), {
        ...entry,
        source: [...entry.source, event.id],
      });
    }
    case 'promptCancel':
      return { ...state, held: omit(state.held, payload.message) };
    case 'toolDeliver':
      return append(state, threadOf(event), { role: 'event', blocks: [payload.result], source: [event.id] });
    case 'hookEnd':
      return payload.blocks
        ? append(state, threadOf(event), { role: 'event', blocks: payload.blocks, source: [event.id] })
        : state;
    case 'threadOpen':
      if (payload.mode === 'light') {
        return openLight(state, event, payload);
      }
      // A fork of another conversation has no parent in this log, so its history starts empty.
      return open(state, threadOf(event), {
        parent: payload.from?.feed ? undefined : payload.from?.thread,
        mode: payload.mode,
        ...(payload.purpose !== undefined ? { purpose: payload.purpose } : {}),
        ...(event.sender.name !== undefined ? { owner: event.sender.name } : {}),
        fresh: payload.mode === 'fresh' || payload.from?.feed !== undefined,
        seen: payload.mode === 'fork' ? forkSeen(state, payload.from) : seenAt(state, payload.from),
        entries: [],
      });
    case 'turnBegin':
      return open(state, threadOf(event), {
        parent: payload.from?.thread,
        fresh: false,
        seen: seenAt(state, payload.from),
        entries: [],
      });
    case 'turnEnd': {
      const id = threadOf(event);
      const turn = id === undefined ? undefined : live(state, id);
      return id !== undefined && turn ? mergeInto(state, id, turn.entries) : state;
    }
    case 'threadMerge': {
      const thread = threadOf(event);
      if (thread === undefined || state.threads[thread]?.closed) {
        return state;
      }

      const merged = state.threads[thread]?.entries ?? [];
      return payload.mode === 'summary'
        ? mergeInto(state, thread, [{ role: 'event', blocks: payload.summary ?? [], source: [event.id] }])
        : mergeInto(state, thread, merged);
    }
    case 'threadClose': {
      const thread = threadOf(event);
      return thread !== undefined && live(state, thread) ? { ...state, threads: end(state.threads, thread) } : state;
    }
    case 'compact':
      return compact(state, { id: event.id, from: payload.from, to: payload.to, summary: payload.summary });
    case 'rewind': {
      const from = state.entries.findIndex((entry) => entry.source.includes(payload.from));
      return threadOf(event) === undefined && from !== -1 ? { ...state, entries: state.entries.slice(0, from) } : state;
    }
    case 'fork':
      return { ...state, origin: payload.from };
    case 'requestResolve': {
      const resolve = (entry: PromptEntry): PromptEntry =>
        entry.source.includes(payload.message) ? { ...entry, blocks: resolveRequest(entry.blocks, payload) } : entry;
      return {
        ...state,
        entries: state.entries.map(resolve),
        threads: Object.fromEntries(
          Object.entries(state.threads).map(([id, buffer]) => [
            id,
            { ...buffer, entries: buffer.entries.map(resolve) },
          ]),
        ),
      };
    }
    default:
      return state;
  }
};

//
// Durable: the reducers above, with a codec so a checkpoint can be stored and resumed.
//

/**
 * A reducer whose state can be stored, so a reader resumes from a saved checkpoint instead of refolding the feed.
 */
export interface Durable<S> extends Reducer<S> {
  /** Names the reducer and its state shape; a stored checkpoint under a different id is never read back. */
  readonly id: string;
  readonly schema: Schema.Codec<S, unknown>;
  /** Points decoded refs at a database, since a stored ref keeps its URI but not what resolves it. */
  readonly rebind?: (state: S, makeRef: MakeRef) => S;
}

export type MakeRef = <T extends Obj.Unknown>(ref: Ref.Ref<T>) => Ref.Ref<T>;

const EventIds = Schema.Array(Trajectory.EventId);
const ThreadIds = Schema.Array(Trajectory.ThreadId);

const SessionStateSchema = Schema.Struct({
  queue: EventIds,
  alarms: Schema.Array(
    Schema.Struct({ id: Trajectory.EventId, wakeAt: Schema.Number, message: Schema.optional(Schema.String) }),
  ),
  skills: Trajectory.ContextBind.fields.skills,
  objects: Trajectory.ContextBind.fields.objects,
  background: Schema.Array(Schema.Struct({ toolCallId: Schema.String, pid: Schema.optional(Schema.String) })),
  threads: Schema.Array(
    Schema.Struct({
      id: Trajectory.ThreadId,
      mode: Trajectory.ThreadMode,
      status: Schema.Literals(['open', 'merged', 'completed', 'failed', 'cancelled']),
    }),
  ),
  model: Schema.optional(Trajectory.ModelChange.fields.model),
  turns: ThreadIds,
  rejected: EventIds,
  selfWakes: Schema.Number,
});

const ThreadViewSchema = Schema.Struct({
  items: Schema.Array(
    Schema.Struct({
      id: Trajectory.EventId,
      sender: Trajectory.Sender,
      blocks: Schema.Array(ContentBlock.Any),
      created: Schema.String,
      thread: Schema.optional(Trajectory.ThreadId),
      lane: Schema.optional(Trajectory.ThreadId),
      block: Schema.optional(Schema.String),
      status: Schema.Literals(['queued', 'consumed', 'cancelled', 'sent', 'rewound']),
    }),
  ),
  lanes: Schema.Array(
    Schema.Struct({
      id: Trajectory.ThreadId,
      kind: Schema.Literals(['turn', 'fork', 'fresh', 'light']),
      from: Schema.optional(Trajectory.EventId),
      merged: Schema.optional(Trajectory.MergeMode),
      status: Schema.Literals(['running', 'waiting', 'done', 'failed']),
      owner: Trajectory.Sender,
      created: Schema.String,
      purpose: Schema.optional(Schema.String),
      waitingOn: Schema.optional(Trajectory.ThreadId),
      overlapped: Schema.optional(Schema.Boolean),
      beside: Schema.optional(Schema.Array(Trajectory.ThreadId)),
      backgrounded: Schema.optional(Schema.Boolean),
    }),
  ),
  laneOf: Schema.Record(Trajectory.ThreadId, Trajectory.ThreadId),
});

const PromptEntrySchema = Schema.Struct({
  role: Trajectory.Role,
  name: Schema.optional(Schema.String),
  blocks: Schema.Array(ContentBlock.Any),
  source: EventIds,
  at: Schema.Number,
  ephemeral: Schema.optional(Schema.Boolean),
});

const PromptStateSchema = Schema.Struct({
  entries: Schema.Array(PromptEntrySchema),
  compactions: Schema.Array(
    Schema.Struct({
      id: Trajectory.EventId,
      from: Trajectory.EventId,
      to: Trajectory.EventId,
      summary: Schema.Array(ContentBlock.Any),
    }),
  ),
  held: Schema.Record(Schema.String, PromptEntrySchema),
  threads: Schema.Record(
    Schema.String,
    Schema.Struct({
      parent: Schema.optional(Trajectory.ThreadId),
      mode: Schema.optional(Trajectory.ThreadMode),
      fresh: Schema.Boolean,
      seen: Schema.Number,
      closed: Schema.optional(Schema.Boolean),
      purpose: Schema.optional(Schema.String),
      owner: Schema.optional(Schema.String),
      entries: Schema.Array(PromptEntrySchema),
    }),
  ),
  position: Schema.Number,
  positions: Schema.Record(Trajectory.EventId, Schema.Number).pipe(
    Schema.decodeTo(
      Schema.HashMap(Trajectory.EventId, Schema.Number),
      SchemaTransformation.transform({
        decode: (record) => HashMap.fromIterable(Object.entries(record)),
        encode: (positions) => Object.fromEntries(positions),
      }),
    ),
  ),
  stale: Schema.Record(Schema.String, EventIds),
  origin: Schema.optional(Trajectory.ThreadOrigin),
});

export const session: Durable<SessionState> = {
  ...sessionFold,
  id: 'session@3',
  schema: SessionStateSchema,
  rebind: (state, makeRef) => ({
    ...state,
    skills: state.skills.map((ref) => makeRef(ref)),
    objects: state.objects.map((ref) => makeRef(ref)),
  }),
};

export const thread: Durable<ThreadView> = { ...threadFold, id: 'thread@8', schema: ThreadViewSchema };

export const prompt: Durable<PromptState> = {
  ...promptFold,
  id: 'prompt@4',
  schema: PromptStateSchema,
  rebind: (state, makeRef) =>
    state.origin?.feed ? { ...state, origin: { ...state.origin, feed: makeRef(state.origin.feed) } } : state,
};
