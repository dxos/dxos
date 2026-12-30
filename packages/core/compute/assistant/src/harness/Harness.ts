//
// Copyright 2026 DXOS.org
//

import * as Tool from 'effect/ai/Tool';
import * as Toolkit from 'effect/ai/Toolkit';
import * as Cause from 'effect/Cause';
import * as Clock from 'effect/Clock';
import * as Deferred from 'effect/Deferred';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Queue from 'effect/Queue';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';
import * as Semaphore from 'effect/Semaphore';
import * as Struct from 'effect/Struct';

import { AiService, Model, OpaqueToolkit } from '@dxos/ai';
import type * as Agent from '@dxos/compute/Agent';
import * as Cancellation from '@dxos/compute/Cancellation';
import type * as Credential from '@dxos/compute/Credential';
import * as Hook from '@dxos/compute/Hook';
import type * as Instructions from '@dxos/compute/Instructions';
import type * as Operation from '@dxos/compute/Operation';
import type * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as Reducer from '@dxos/compute/Reducer';
import * as StorageService from '@dxos/compute/StorageService';
import * as Trace from '@dxos/compute/Trace';
import * as Trajectory from '@dxos/compute/Trajectory';
import * as Transcript from '@dxos/compute/Transcript';
import { Annotation, Database, type Feed, Filter, Obj, type Registry } from '@dxos/echo';
import { BaseError } from '@dxos/errors';
import { DXN } from '@dxos/keys';
import { log } from '@dxos/log';
import { ContentBlock, Message } from '@dxos/types';
import { markWork, trim } from '@dxos/util';

import { Alarm, type PendingState, SessionStore, ThreadToolkit, TrajectoryStore } from '../session/index.ts';
import {
  getOperationFromTool,
  makeToolExecutionService,
  makeToolResolverFromOperations,
} from '../tool-runtime/index.ts';
import * as ChatLock from './ChatLock.ts';
import { type DelegationStrategy } from './delegation-strategy.ts';
import { type Entry, type Extension, type Mode, modeNote, refusal } from './Extension.ts';
import * as Lanes from './Lanes.ts';
import { type ThreadingOptions, runLanes, tenantOf } from './thread-scheduler.ts';
import {
  type MakeTurnProducer,
  type TurnProducer,
  type TurnRequest,
  makeAiSessionTurnProducer,
} from './turn-producer.ts';

/** A child the harness started: a tool call, a request hook or a delegated task. */
export type ChildId = Process.ID;

/** The child is gone: it ended before the host could be asked for its exit. */
export class ChildGoneError extends BaseError.extend('ChildGoneError', 'Child is gone') {}

/** The harness was closed; it takes no more calls. */
export class HarnessClosedError extends BaseError.extend('HarnessClosedError', 'Harness is closed') {}

/**
 * What the harness asks of whatever runs it: starting, awaiting and stopping the child work of a conversation. The
 * host binds each to its own machinery (the process API, for `SessionProcess`), so the harness names none of it.
 */
export interface Host {
  /** Starts `operation` as a child whose exit the host reports through {@link Harness.childExited}. */
  readonly spawnChild: (operation: Operation.Definition.Any, input: unknown) => Effect.Effect<ChildId>;
  /** The child's exit, waiting for it when it still runs. */
  readonly awaitChild: (child: ChildId) => Effect.Effect<Exit.Exit<unknown>, ChildGoneError>;
  readonly stopChild: (child: ChildId) => Effect.Effect<void>;
}

/** When the host calls {@link Harness.run} next. */
export type Wake = {
  /** Epoch milliseconds; a time not after now means at once. Absent: no call is needed. */
  readonly at?: number;
  /** The work the harness was given is finished, so the host may end. */
  readonly settled: boolean;
};

/** How much one {@link Harness.run} may do; checked between queue entries, so a turn is never cut by it. */
export type RunLimits = {
  /** Entries taken from the queue. */
  readonly steps?: number;
  /** No entry is taken once this has passed since the call. */
  readonly time?: Duration.Duration;
};

/** A prompt for the conversation. */
export type Input = {
  readonly message: Message.Message;
  /** The fork the input goes into; main when absent. */
  readonly thread?: Trajectory.ThreadId;
  /** The agent's own work queued it, so it runs on the harness's own agent whatever it says. */
  readonly self?: boolean;
};

export type HarnessOptions = {
  /** The conversation the harness runs. */
  chat: Agent.Session;
  feed: Feed.Feed;
  instructions?: Instructions.Instructions;
  host: Host;

  systemPrompt?: string;

  /** Produces each turn. Defaults to {@link makeAiSessionTurnProducer}. */
  makeTurnProducer?: MakeTurnProducer;

  /** Model used when the conversation has not selected one. */
  defaultModel?: DXN.DXN;

  /** The provider that serves the model: the catalog's shared model ids are served by several. */
  provider?: DXN.DXN;

  /**
   * Long-running tool calls are moved to the background and the agent is told when they complete.
   * @default false
   */
  enableToolBackgrounding?: boolean;

  /** When provided, outstanding work is delegated to child processes after each turn. */
  delegationStrategy?: DelegationStrategy;

  /** Light threads: when set, a prompt that arrives while a turn runs gets a lane of its own. */
  threading?: ThreadingOptions;

  /** The MCP servers a turn connects, read when each turn begins. */
  mcpServers?: TurnRequest['mcpServers'];

  /** The lifecycle hooks the host can run; which of them a request runs is resolved when it begins. */
  hooks?: () => readonly Hook.Definition[];

  /** Opt-in behaviour around the turns, called in this order; none by default. */
  extensions?: readonly Extension[];

  /** Wraps each turn, for what the host reports about it while it runs. */
  aroundTurn?: <A, E, R>(turn: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R | Trace.TraceService>;
};

/** What the host's context must hold while the harness works. */
export type Services =
  | AiService.AiService
  | Credential.CredentialsService
  | Database.Service
  | OpaqueToolkit.OpaqueToolkitProvider
  | Operation.Service
  | OperationHandlerSet.OperationHandlerProvider
  | Process.ManagerService
  | Registry.Service
  | StorageService.StorageService
  | Trace.TraceService;

/** The loop of one conversation, stepped by its host. */
export interface Harness {
  /** Queues an input durably; runs no turn. */
  readonly submit: (input: Input) => Effect.Effect<Wake, HarnessClosedError, Services>;
  /** Queues a wake the agent asked for, due at `at`. */
  readonly setAlarm: (at: number, message?: string) => Effect.Effect<Wake, HarnessClosedError, Services>;
  /** Runs what is due, until none is left or a limit is reached. */
  readonly run: (limits?: RunLimits) => Effect.Effect<Wake, HarnessClosedError, Services>;
  /** A child the harness started has ended. */
  readonly childExited: (child: ChildId) => Effect.Effect<Wake, HarnessClosedError, Services>;
  /** Ends the running turns and the children; answers with the ids of the inputs it withdrew. */
  readonly stop: Effect.Effect<string[], HarnessClosedError, Services>;
  /** Releases what the harness holds, stopping nothing; every later call fails. */
  readonly close: Effect.Effect<void, never, Services>;
  /** Drops the inputs an earlier harness left, for a conversation this harness does not resume. */
  readonly discardInherited: Effect.Effect<void, HarnessClosedError, Services>;
  /** The host's next call as things stand, for a harness that has just been built. */
  readonly wake: () => Wake;
}

/**
 * How long to wait before re-reading a queue that contradicts a write this process just made, and
 * how many times. A hosted runtime serves the read from an eventually-consistent index, and the lag
 * measured on EDGE is single-digit milliseconds — the cap is what keeps a write that never lands
 * from waking the agent forever.
 */
const UNSEEN_WRITE_RETRY_MS = 250;

/** How much of a sub-agent's result the trace keeps: enough to read, never the whole payload. */
const RESULT_PREVIEW_LENGTH = 200;

/**
 * How long a failed-request hook may run: the turn's failure waits on it, so a stalled hook (e.g. a channel that never
 * answers a send) would otherwise keep the failed request open.
 */
export const FAILED_REQUEST_HOOK_TIMEOUT = Duration.seconds(30);

/**
 * A short, safe rendering of a sub-agent's result for the trace.
 *
 * Guarded because this sits between removing the child from `delegations` and running the strategy's
 * `onComplete`: a `BigInt` or a cycle would throw here, become a defect, and take the whole return
 * path with it — the work item would never be updated and work waiting on it never reconciled.
 * Losing the preview is survivable; losing the return is not.
 */
const resultPreview = (value: unknown): string | undefined => {
  let text: string | undefined;
  try {
    text = typeof value === 'string' ? value : JSON.stringify(value);
  } catch {
    return undefined;
  }
  if (text === undefined) {
    return undefined;
  }
  return text.length > RESULT_PREVIEW_LENGTH ? `${text.slice(0, RESULT_PREVIEW_LENGTH)}…` : text;
};

const MAX_UNSEEN_WRITE_WAKES = 20;

/**
 * How long to wait before asking again whether an open turn is this device's, after the record of that could not be
 * read: doubled each time up to the longest, as a store that fails for good must not keep the process busy.
 */
const UNREAD_ORIGIN_RETRY_MS = { first: 1_000, longest: 60_000 };

/** `SpaceProperties` (`@dxos/client-protocol`), by typename: the space's hook settings are on it. */
const SPACE_PROPERTIES_TYPENAME = 'org.dxos.type.spaceProperties';

/**
 * Builds the loop of one conversation: its queue, its turns, its children and its wakes.
 * It runs nothing until the host calls it, and each call answers with the host's next one.
 */
export const make = (options: HarnessOptions): Effect.Effect<Harness, never, Services> =>
  Effect.gen(function* () {
    // Owns what the harness builds: the producers end when the harness closes, or here if building it fails.
    const scope = yield* Scope.make();
    return yield* build(options, scope).pipe(
      Effect.onExit((exit) => (Exit.isSuccess(exit) ? Effect.void : Scope.close(scope, exit))),
    );
  });

const build = (options: HarnessOptions, scope: Scope.Closeable): Effect.Effect<Harness, never, Services> =>
  Effect.gen(function* () {
    const { chat, feed, instructions, host } = options;
    // Read time from the ambient Effect Clock so alarm scheduling and the due-check stay
    // consistent (and both honor a TestClock under tests).
    const clock = yield* Clock.Clock;
    const now = () => clock.currentTimeMillisUnsafe();
    let closed = false;
    // Completed by `stop`, which ends whatever `run` is doing.
    let stopped = yield* Deferred.make<void>();
    // The host's next call, as the last op left it: a wake time, and whether the work is finished.
    let wakeAt: number | undefined;
    let settled = false;
    const arm = (delay: number) =>
      Effect.sync(() => {
        wakeAt = now() + delay;
        settled = false;
      });
    const settle = () => {
      settled = true;
    };
    const wakeOf = (): Wake => ({ ...(wakeAt !== undefined ? { at: wakeAt } : {}), settled });
    const runtime = yield* Effect.context<Database.Service>();
    const makeTurnProducer = options.makeTurnProducer ?? makeAiSessionTurnProducer;
    // Scoped acquisition: the producer's teardown registers with this process's scope.
    const session = yield* makeTurnProducer({
      chat,
      feed,
      runtime,
      instructions: instructions ? [instructions] : [],
    }).pipe(Scope.provide(scope));
    const sessionStore = new SessionStore();
    const chatId = ChatLock.idOf(feed);
    // When a person stopped the process, as opposed to its tab closing, which leaves the work for later.
    let cancelledAt: number | undefined;
    const cancellation = yield* Cancellation.signal;
    cancellation.addEventListener('abort', () => (cancelledAt = now()), { once: true });
    const threading = options.threading;
    const threadPolicy: TrajectoryStore.ThreadPolicy = {
      ...TrajectoryStore.DEFAULT_THREAD_POLICY,
      ...threading?.policy,
    };
    // Agents sharing the chat, each with its own producer; built up front so their teardown joins the process scope.
    const tenants = new Map<string, { producer: TurnProducer; model?: DXN.DXN }>();
    for (const tenant of threading?.tenants ?? []) {
      tenants.set(tenant.name, {
        producer: yield* tenant
          .makeTurnProducer({ chat, feed, runtime, instructions: instructions ? [instructions] : [] })
          .pipe(Scope.provide(scope)),
        model: tenant.model,
      });
    }
    // Prompts this process queued for itself (a hook or tool continuing its work): they run on the process's own
    // agent whatever they say, so agents sharing the chat can never prompt one another and run off talking.
    const selfQueued = new Set<string>();
    // The agent each message to another agent's thread is for, kept across a restart, which forgets the thread: the
    // message then runs as a prompt of its own, and must not reach a different agent.
    let postOwners = yield* PostOwnersCell.get;
    const dropPostOwners = Effect.suspend(() => {
      const kept = Object.entries(postOwners).filter(([id]) => !ackedEntries.includes(id));
      if (kept.length === Object.keys(postOwners).length) {
        return Effect.void;
      }
      postOwners = Object.fromEntries(kept);
      return PostOwnersCell.set(postOwners);
    });
    const addressee = (message: Message.Message) => {
      const owner = postOwners[message.id];
      if (owner !== undefined) {
        return threading?.tenants?.find((tenant) => tenant.name === owner);
      }
      return selfQueued.has(message.id) ? undefined : tenantOf(message, threading?.tenants);
    };
    // Signals the lane scheduler that a prompt was queued while it runs; the alarm that also fires waits its turn.
    const wake = yield* Queue.sliding<void>(1);
    // Threads running a delegated subagent's task, as the lane scheduler found them.
    const subagentThreads = new Set<Trajectory.ThreadId>();
    // The lanes with a turn running or about to: what a thread may message or stop. The turn on main
    // is kept under `MAIN`, since only one runs there at a time.
    const lanes = new Map<LaneKey, OpenLane>();
    // Messages threads sent each other, by id, until a turn of the thread they were sent to answers them. Held in
    // memory: after a restart a message still queued runs as a prompt of its own, so it is never lost.
    const posts = new Map<string, Post>();
    const pendingPosts = (to: LaneKey) => [...posts.values()].filter((post) => post.to === to && !post.taken);
    // KV holds only undelivered tool results; queued prompts and alarms live in the feed via
    // `sessionStore`.
    let toolResults: ToolResultEvent[] = [...(yield* ToolResultsCell.get)];
    let ackedEntries: string[] = [...(yield* AckedEntriesCell.get)];
    let selfWakes = yield* SelfWakesCell.get;
    const storageService = yield* StorageService.StorageService;
    const toolCallManager = new ToolCallManager(storageService);
    yield* toolCallManager.load();

    // Queued tool results were never consumed by onAlarm — reported flags from the synchronous
    // execution path are stale after reload and would cause onAlarm to drop them.
    yield* toolCallManager.reconcileWithInputQueue(toolResults);

    // Queue entries this incarnation wrote but has not yet read back. A hosted process's queue
    // read is served by the space INDEX, which is eventually consistent: the agent appends a
    // prompt and, milliseconds later, its own read returns empty — the index catches up a beat
    // afterwards, but by then the agent has already concluded there is no work and gone idle,
    // and nothing looks again. Locally the same read is served from the resident feed handle, so
    // this never happens off a hosted runtime. Counted rather than flagged so a burst of prompts
    // is not mistaken for one.
    // Held by id, not counted: a resumed process can dequeue an OLDER entry it did not write,
    // and a bare count would treat that as its own write becoming visible — zeroing the budget
    // while this incarnation's prompt is still unread, so the next empty read completes the
    // process and drops it. In memory because it describes this incarnation's writes only; a
    // later one re-reads the feed from scratch.
    // Each with the time it was made, as a stop withdraws only what came before it.
    const unseenWriteIds = new Map<string, number>();
    let unseenWriteWakes = 0;

    // Alarms written by this incarnation, keyed by id, until a read confirms the index has them.
    // `wakes` counts reads that did not show the alarm, which is what distinguishes an index
    // still catching up from one that is gone — a due time cannot: an alarm set for an instant
    // already past reads as "due" on the very first look, before the index has had any chance.
    const unseenAlarms = new Map<string, { wakeAt: number; wakes: number }>();

    // Prompts a stop withdrew before the feed showed them. A cancel that reaches the feed ahead of its prompt does not
    // count, so each is kept from running until the feed shows it withdrawn; `cancelled` once a cancel is sure to count.
    const withdrawing = new Map<string, { cancelled: boolean }>();
    let withdrawingWakes = 0;
    const isWithdrawing = () => withdrawing.size > 0 && withdrawingWakes < MAX_UNSEEN_WRITE_WAKES;
    // Prompts whose write has not been acknowledged.
    const writing = new Set<string>();

    // Queues a prompt of this process. Written apart from the caller, which a stop may interrupt while the write goes on.
    const enqueue = Effect.fnUntraced(function* (message: Message.Message, thread?: Trajectory.ThreadId) {
      // Recorded before the write, which yields: a completion check running meanwhile must see the prompt as owed.
      unseenWriteIds.set(message.id, Date.parse(message.created));
      writing.add(message.id);
      const write = yield* sessionStore
        .enqueueMessage(feed, message, thread)
        .pipe(
          Effect.ensuring(Effect.sync(() => writing.delete(message.id))),
          Effect.andThen(
            Effect.suspend(() =>
              withdrawing.has(message.id) ? TrajectoryStore.cancelPrompt(feed, message.id) : Effect.void,
            ),
          ),
          Effect.forkDetach({ startImmediately: true }),
        );
      yield* Fiber.join(write);
    });

    let unreadOriginRetry = UNREAD_ORIGIN_RETRY_MS.first;

    // Prompts to drop if they are this device's, which the record could not tell yet: none runs until it does.
    let undecided: ReadonlySet<string> = new Set();
    const loadPending = (options?: Parameters<SessionStore['loadPending']>[1]) =>
      Effect.map(sessionStore.loadPending(feed, options), (state): PendingState => {
        const held = state.pendingMessages.filter(({ id }) => undecided.has(id));
        return {
          ...state,
          pendingMessages: state.pendingMessages.filter(({ id }) => !undecided.has(id) && !withdrawing.has(id)),
          unread: [...state.unread, ...held.map(({ id }) => id)],
        };
      });

    // Schedules the process alarm from durable state: immediately when work is queued, at the
    // earliest pending alarm otherwise, not at all when idle.
    const reconcileAlarmWith = (state: PendingState): Effect.Effect<void> => {
      // An alarm this incarnation wrote leaves the unseen set once the read can see it; until
      // then it is the only record of a wake, so arming from the read alone would arm nothing.
      for (const alarm of state.pendingAlarms) {
        unseenAlarms.delete(alarm.id);
      }
      const observed = state.pendingAlarms[0]?.wakeAt;
      const wakeAts = [
        ...(observed != null ? [observed] : []),
        ...[...unseenAlarms.values()].map(({ wakeAt }) => wakeAt),
        ...(state.unread.length > 0 ? [now() + unreadOriginRetry] : []),
        ...(isWithdrawing() ? [now() + UNSEEN_WRITE_RETRY_MS] : []),
      ];
      unreadOriginRetry =
        state.unread.length > 0
          ? Math.min(unreadOriginRetry * 2, UNREAD_ORIGIN_RETRY_MS.longest)
          : UNREAD_ORIGIN_RETRY_MS.first;
      const delay = computeAlarmDelay({
        hasPendingWork:
          toolResults.length > 0 ||
          state.pendingMessages.length > 0 ||
          // A prompt written since `state` was read asked for a wake now, which a later alarm would replace.
          (unseenWriteIds.size > 0 && unseenWriteWakes < MAX_UNSEEN_WRITE_WAKES),
        wakeAt: wakeAts.length > 0 ? Math.min(...wakeAts) : null,
        now: now(),
      });
      return delay != null ? arm(delay) : Effect.void;
    };
    const reconcileAlarm = Effect.flatMap(loadPending(), reconcileAlarmWith);

    // Hydration: the work is durable (queued prompts and alarms on the feed, undelivered tool
    // results in KV) but the process alarm is not, and a rehydrated process is not handed its
    // pending input events again — so it must re-arm from that durable state here or sit idle
    // with work waiting. What was already pending is also what `onSpawn` decides the fate of.
    const startupPending = yield* loadPending();
    yield* reconcileAlarmWith(startupPending);

    // Optional supervisor behaviour: when a strategy is provided, the agent reconciles
    // outstanding work into linked child processes after each turn and folds their results back
    // into the conversation on completion. Absent (the default), the process behaves as a plain
    // conversational agent.
    const strategy = Option.fromNullishOr(options.delegationStrategy);
    let delegations: Delegation[] = [...(yield* DelegationsCell.get)];
    // Background end-request hooks still running as children; persisted so a rehydrated process
    // still waits for them, and so it knows the request they belong to has already ended.
    let asyncHooks: Process.ID[] = [...(yield* AsyncHooksCell.get)];
    // The hook each of them runs, and the hooks owed one more run because a request ended while their copy was still
    // running: a hook that reads the conversation from a cursor would record the same messages twice if two copies ran.
    let asyncHookKeys: Record<Process.ID, string> = { ...(yield* AsyncHookKeysCell.get) };
    let asyncHookReruns: string[] = [...(yield* AsyncHookRerunsCell.get)];
    // Exits of children this process did not recognise yet: child events run concurrently with
    // the handler, so a background hook can exit before its pid is registered below.
    const untrackedExits = new Set<Process.ID>();

    // The chat's own selection wins: the process is bound to the chat, so the model it runs on is
    // recovered from the chat on rehydration like the instructions are.
    const model = chat.session?.model ?? options.defaultModel;
    const requestModelLayer = AiService.languageModel(DXN.getName(model ?? Model.claudeSonnet5.id), {
      provider: options.provider,
    });

    const childServices = yield* Effect.context<
      Process.ManagerService | OperationHandlerSet.OperationHandlerProvider
    >();

    // Queues a hook's follow-up as the next prompt. Armed like any other queued write, since the
    // eventually-consistent read may not show it to the completion check that runs next.
    const extensions = options.extensions ?? [];
    const extensionToolkits = extensions.flatMap((extension) => (extension.tools ? [extension.tools] : []));
    const extensionTools = extensionToolkits.length > 0 ? OpaqueToolkit.merge(...extensionToolkits) : undefined;
    const switches: Readonly<Record<string, Mode>> = Object.assign(
      {},
      ...extensions.map((extension) => extension.switches ?? {}),
    );
    // The mode of the last turn: a turn in another one gets the mode's note.
    let lastMode: string | undefined;
    // Whether the extensions were asked to continue the request since the last turn.
    let extensionsAsked = true;

    const enqueueFollowUp = Effect.fnUntraced(function* (text: string) {
      const message = Message.make({
        sender: { role: 'user' },
        blocks: [ContentBlock.Text.make({ text, disposition: 'synthetic' })],
      });
      yield* enqueue(message);
      yield* arm(0);
    });

    // Starts a background hook as a linked child, so its exit wakes `onChildEvent`. A hook whose copy from an earlier
    // request is still running is not started beside it: it is owed one more run, which starts when that copy exits
    // and reads what the requests in between added.
    const startAsyncHook = Effect.fnUntraced(function* (hook: Hook.Definition) {
      if (asyncHooks.some((pid) => asyncHookKeys[pid] === hook.key)) {
        if (!asyncHookReruns.includes(hook.key)) {
          asyncHookReruns = [...asyncHookReruns, hook.key];
          yield* AsyncHookRerunsCell.set(asyncHookReruns);
        }
        return;
      }
      const pid = yield* host.spawnChild(hook.operation, { ...hook.input });
      if (untrackedExits.delete(pid)) {
        return;
      }
      asyncHooks.push(pid);
      asyncHookKeys = { ...asyncHookKeys, [pid]: hook.key };
      yield* AsyncHooksCell.set(asyncHooks);
      yield* AsyncHookKeysCell.set(asyncHookKeys);
    });

    // Snapshots the end-request and failed-request hooks for the request now beginning, and records why each runs
    // and any plugin a setting turns on that this host lacks, so a hook that did not run is still on file. Returns
    // the request's failed-request hooks, kept by its own turn since another request's turn can begin before this
    // one fails.
    const resolveRequestHooks = Effect.gen(function* () {
      const [properties] = yield* Database.query(Filter.type(DXN.make(SPACE_PROPERTIES_TYPENAME))).run;
      const resolve = (event: Hook.Definition['event']) =>
        Hook.resolve({
          catalog: options.hooks?.() ?? [],
          event,
          space: properties && Annotation.get(properties, Hook.SettingsAnnotation).pipe(Option.getOrUndefined),
          instructions:
            instructions && Annotation.get(instructions, Hook.SettingsAnnotation).pipe(Option.getOrUndefined),
          skillKeys: new Set(session.getSkills().flatMap((skill) => Obj.getMeta(skill).key ?? [])),
        });
      const record = Effect.fnUntraced(function* (event: Hook.Definition['event']) {
        const resolution = resolve(event);
        const run = resolution.run.map((hook) => hook.key);
        if (run.length + resolution.inactive.length + resolution.missing.length > 0) {
          yield* Trace.write(Trace.AgentHooksResolved, { ...resolution, run, event });
        }
        return { hooks: resolution.run, run };
      });
      yield* RequestHooksCell.set((yield* record('end-request')).run);
      return (yield* record('failed-request')).hooks;
    });

    // Runs `hook` as a child operation with `conversation` set so it can read the conversation, and returns its
    // output. A wait cut short (a failed-request hook past its deadline) stops the child too, so a stalled send
    // cannot post later, after the person has asked again and been answered.
    const runHook = (hook: Hook.Definition) =>
      Effect.gen(function* () {
        const pid = yield* host.spawnChild(hook.operation, { ...hook.input });
        return yield* host.awaitChild(pid).pipe(
          Effect.flatMap((exit) => exit),
          Effect.onInterrupt(() => host.stopChild(pid)),
        );
      });

    // Fires the end-request hooks snapshotted when the request began. Returns whether one queued a follow-up,
    // which continues the request instead of ending it. A failing hook is logged and skipped, so it cannot abort
    // the request or its sibling hooks.
    const runEndRequestHooks = Effect.gen(function* () {
      const catalog = options.hooks?.() ?? [];
      const hooks = (yield* RequestHooksCell.get).flatMap((key) => catalog.filter((hook) => hook.key === key));
      let followedUp = false;
      for (const hook of hooks) {
        yield* Effect.gen(function* () {
          if (hook.async) {
            // Not awaited, so the request settles now and the next prompt's turn can start; `onChildEvent`
            // completes the process once every background hook is done.
            yield* startAsyncHook(hook);
            return;
          }
          const followUp = Hook.followUp(yield* runHook(hook));
          if (followUp !== undefined) {
            yield* enqueueFollowUp(followUp);
            followedUp = true;
          }
        }).pipe(
          Effect.provide(childServices),
          Effect.catchCause((cause) =>
            Effect.sync(() => log.warn('end-request hook failed', { operation: hook.operation.meta.key, cause })),
          ),
        );
      }
      return followedUp;
    });

    // Fires the failed-request hooks, each awaited, even an async one: the process ends with the failure, so
    // nothing would await it later. A hook that fails or outlasts its deadline is logged and skipped, so the
    // failure still ends the process.
    const runFailedRequestHooks = (hooks: readonly Hook.Definition[]) =>
      Effect.forEach(
        hooks,
        (hook) =>
          runHook(hook).pipe(
            Effect.timeout(FAILED_REQUEST_HOOK_TIMEOUT),
            Effect.provide(childServices),
            Effect.catchCause((cause) =>
              Effect.sync(() => log.warn('failed-request hook failed', { operation: hook.operation.meta.key, cause })),
            ),
          ),
        { discard: true },
      );

    // Whether this incarnation has actually run a turn. An empty queue means two different things:
    // after a turn it means the work drained and the process should finish, but on a fresh spawn
    // it is simply a conversation nobody has spoken to yet — `onSpawn` discards what it inherits,
    // so a new process ALWAYS starts empty. Completing on the latter ends the agent before the
    // prompt that spawned it arrives, and `submitInput` then drops that prompt on a finished
    // handle, leaving the reader with no reply and no error.
    let turnRan = false;

    // Whether this request's end-request hooks have fired; reset by every turn, so a request
    // continued by a hook gets its own hooks when it ends. A rehydrated process with background
    // hooks still running has already fired them.
    let endHooksFired = asyncHooks.length > 0;

    // Prompts handed to this process, and those its turns took up: what a stop may withdraw beside another process.
    const submitted = new Set<string>();
    const taken = new Set<string>();

    const pendingWork = (state: PendingState): boolean =>
      state.unread.length > 0 ||
      isWithdrawing() ||
      isAgentWorkPending({
        toolResults,
        pendingMessages: state.pendingMessages,
        pendingAlarms: state.pendingAlarms,
        delegations,
        toolCallManager,
      });

    // A turn that ends with an alarm pending, or a record to read again, leaves the process resident, and the
    // reader is then waiting on the wake rather than on the turn — so the last stage of that turn is no longer
    // what is happening.
    const reportSleeping = (state: PendingState): Effect.Effect<void, never, Trace.TraceService> =>
      state.pendingAlarms.length > 0 || state.unread.length > 0 ? Trace.emitRequestPhase('sleeping') : Effect.void;

    const maybeCompleteWith = (state: PendingState) =>
      Effect.gen(function* () {
        // A result reported inside the turn it belongs to is still sitting in the queue; it is
        // not outstanding work, and counting it as such keeps the agent from ever completing —
        // the head-drop at the top of `onAlarm` cannot help, because nothing arms another wake.
        for (const pid of dropReportedToolResults(toolResults, (pid) => toolCallManager.isReported(pid))) {
          log('drop tool result reported within its turn', { pid });
        }
        if (pendingWork(state)) {
          yield* reportSleeping(state);
          return;
        }

        if (!turnRan && !endHooksFired) {
          // Idle, not done: stay resident so the prompt this process was spawned for can still
          // land. Ahead of the hooks below, which are end-of-REQUEST hooks — there has been no
          // request to end. Nothing is scheduled; the next `onInput` arms the alarm.
          log('agent idle before its first turn, staying resident');
          return;
        }

        if (!endHooksFired) {
          endHooksFired = true;
          // A follow-up is queued work the read may not show yet; the alarm it armed picks it up.
          if (yield* runEndRequestHooks) {
            log('end-request hook queued a follow-up, continuing');
            return;
          }
          // A hook may also have queued work itself, through HarnessService Tier B.
          const after = yield* loadPending();
          if (pendingWork(after)) {
            log('agent work enqueued by end-request hook, continuing');
            yield* reconcileAlarmWith(after);
            yield* reportSleeping(after);
            return;
          }
        }

        if (asyncHooks.length > 0) {
          // Resident rather than done: the linked children keep the process HYBERNATING, which
          // `runUntilSettled` treats as settled, so the reader is not held up by them.
          log('awaiting background end-request hooks', { count: asyncHooks.length });
          return;
        }

        // A prompt this incarnation wrote and no turn has taken up is still owed one, even when it landed after
        // `state` was read (the end-request hooks yield) or the index trails the write: completing now would drop
        // the wake `onInput` armed for it.
        if (unseenWriteIds.size > 0) {
          const { state: view } = yield* TrajectoryStore.load(feed, Reducer.thread);
          const settled = new Set(view.items.filter((item) => item.status !== 'queued').map((item) => item.id));
          for (const id of unseenWriteIds.keys()) {
            if (settled.has(id)) {
              unseenWriteIds.delete(id);
            }
          }
          if (unseenWriteIds.size > 0) {
            log('agent work complete but a written prompt is unread, staying', { unseen: unseenWriteIds.size });
            yield* reportSleeping(state);
            return;
          }
        }

        // Asked once a turn: a wake that ran no turn must not have an extension continue the request again.
        if (!extensionsAsked) {
          extensionsAsked = true;
          for (const extension of extensions) {
            const followUp = extension.requestEnded ? yield* extension.requestEnded : undefined;
            if (followUp !== undefined) {
              log('extension continues the request', { extension: extension.name });
              yield* enqueueFollowUp(followUp);
              return;
            }
          }
        }

        log('agent work complete');
        settle();
      });

    const maybeComplete = Effect.flatMap(loadPending(), maybeCompleteWith);

    // The reader's prompts queued since the running turn began, which it takes up at its next step boundary. A
    // follow-up this process queued for itself waits for the turn to end, as it asked to.
    // Each prompt taken is recorded in `taken`, the running turn's, so once the turn ends it is acked like the
    // turn's own prompt.
    const steer = (taken: string[]) =>
      Effect.gen(function* () {
        const queued = yield* sessionStore.loadQueued(feed);
        const prompts = queued.filter(
          (message) =>
            isUserPrompt(message) &&
            !selfQueued.has(message.id) &&
            !ackedEntries.includes(message.id) &&
            !undecided.has(message.id) &&
            !withdrawing.has(message.id),
        );
        for (const message of prompts) {
          // Read back: the completion check need not wait for it any more.
          unseenWriteIds.delete(message.id);
          taken.push(message.id);
        }
        // The reader spoke, so the agent's self-wake budget starts over, as it does for a dequeued prompt; the turn
        // saves it when it ends.
        if (prompts.length > 0) {
          selfWakes = 0;
        }
        return prompts;
      });

    // The messages other threads sent `lane` to read now, taken up at its next step boundary.
    const steerLane = (lane: LaneKey, taken: string[]) =>
      Effect.sync(() =>
        pendingPosts(lane)
          // Having handed its request over, the turn may only end, so what comes now waits for a further one.
          .filter((post) => post.when === 'now' && post.queued && lanes.get(lane)?.handedTo === undefined)
          .map((post) => {
            post.taken = true;
            if (post.request !== undefined) {
              lanes.get(lane)?.tookOver.push(post);
            }
            unseenWriteIds.delete(post.message.id);
            taken.push(post.message.id);
            return post.message;
          }),
      );

    // Settles the messages the stopped turn of `lane` had taken up. Those it never got to read are due again, in a turn
    // of their own; of those it had read, returns the requests other threads had handed over, which end unanswered.
    const settlePosts = Effect.fnUntraced(function* (lane: LaneKey, { tookOver }: OpenLane) {
      const { state: view } = yield* TrajectoryStore.load(feed, Reducer.thread);
      // One the view does not hold yet counts as unread, since the read may trail the write.
      const read = new Set<string>(view.items.filter((item) => item.status !== 'queued').map((item) => item.id));
      for (const post of posts.values()) {
        if (post.to === lane && post.taken && !read.has(post.message.id)) {
          post.taken = false;
        }
      }
      return tookOver.filter((post) => posts.get(post.message.id)?.taken !== false);
    });

    // Ends the operations a stopped turn started, whose results nobody waits for any more.
    const stopToolCalls = (thread: string) =>
      Effect.forEach(
        toolCallManager.unreported(thread),
        (child) => toolCallManager.markAsReported(child).pipe(Effect.andThen(host.stopChild(child))),
        { discard: true },
      );

    /** The running lane a model names by `id`; a string says why there is none. */
    const findLane = Effect.fnUntraced(function* (id: string, self: LaneKey) {
      const { state: view } = yield* TrajectoryStore.load(feed, Reducer.thread);
      // The model may name a turn inside a thread, which stands for the thread.
      const named = Option.getOrUndefined(Schema.decodeUnknownOption(Trajectory.ThreadId)(id));
      const lane = named && view.lanes.find((lane) => lane.id === (view.laneOf[named] ?? named));
      if (lane === undefined) {
        return `There is no thread ${id}.`;
      }
      const key: LaneKey = lane.kind === 'turn' ? MAIN : lane.id;
      const open = lanes.get(key);
      if (open === undefined || (lane.status !== 'running' && lane.status !== 'waiting')) {
        return `Thread ${id} has already finished. Call ${ThreadToolkit.THREAD_WAIT} with its id for what it did.`;
      }
      return key === self ? 'That is this thread.' : { key, open };
    });

    // What the thread tools of the turn answering `request` in `self` do.
    const laneControl = (self: LaneKey, request: ContentBlock.Any[]): Lanes.Control => ({
      list: Effect.map(TrajectoryStore.load(feed, Reducer.thread), ({ state: view }) => {
        const running = view.lanes.filter((lane) => lane.status === 'running' || lane.status === 'waiting');
        return running
          .map((lane) => {
            const items = view.items.filter((item) => item.lane === lane.id);
            const latest = items.at(-1);
            const own = (lane.kind === 'turn' ? MAIN : lane.id) === self ? ' (this thread)' : '';
            // A turn on main has no title, so its prompt says what it is about.
            const requests = items.filter(({ sender }) => sender.role === 'user').map(({ blocks }) => blocks);
            const title = lane.purpose ?? Transcript.requestTitle(requests);
            return (
              `- ${lane.id}${own} [${lane.status}] ${title ?? 'untitled'}` +
              (latest ? `; latest: ${Transcript.titleOf(latest.blocks) ?? latest.blocks.at(-1)?._tag}` : '')
            );
          })
          .join('\n');
      }).pipe(Effect.provideContext(runtime)),
      send: ({ thread, message: text, when, finish }) =>
        Effect.gen(function* () {
          const target = yield* findLane(thread, self);
          if (typeof target === 'string') {
            return finish ? `${target} Do the request yourself.` : target;
          }
          const own = lanes.get(self);
          if (target.open.handedTo !== undefined) {
            return `Thread ${thread} has handed its own request over to thread ${target.open.handedTo}; send it there.`;
          }
          if (own?.tenant !== target.open.tenant) {
            return `Thread ${thread} belongs to another agent, so it takes no messages from this one.`;
          }
          // What it had taken over goes along: the request its turn began with, or those it read while it ran.
          const tookOver = finish ? (own?.tookOver ?? []) : [];
          const began = own?.began;
          const inherited = tookOver.filter((post) => post !== began);
          const words = !finish
            ? []
            : began !== undefined
              ? [began.request ?? Message.extractText(began.message)]
              : request.flatMap((block) =>
                  block._tag === 'text' && block.disposition !== 'synthetic' ? [block.text] : [],
                );
          const inheritedWords = inherited.flatMap((post) => post.request ?? []);
          const message = Message.make({
            sender: { role: 'user', name: TrajectoryStore.BETWEEN_THREADS },
            blocks: [
              {
                _tag: 'text',
                text: [
                  finish ? `Another thread hands you its request: ${text}` : `Message from another thread: ${text}`,
                  ...(words.length > 0 ? [`The request, in the person's words:`, ...words] : []),
                  ...(inheritedWords.length > 0
                    ? ['Requests it had itself taken over, for you to do as well:', ...inheritedWords]
                    : []),
                ].join('\n\n'),
                disposition: 'synthetic',
              },
              // Pictures and files of the request, which the words may refer to.
              ...(finish
                ? [request, ...inherited.map((post) => post.message.blocks)].flatMap((blocks) =>
                    blocks.filter((block) => block._tag !== 'text'),
                  )
                : []),
            ],
          });
          // No yield between the check of the target and the first writes: the target may not end in between.
          const post: Post = {
            to: target.key,
            when,
            message,
            ...(finish ? { request: [...words, ...inheritedWords].join('\n\n') || text } : {}),
            queued: false,
            taken: false,
          };
          posts.set(message.id, post);
          selfQueued.add(message.id);
          unseenWriteIds.set(message.id, Date.parse(message.created));
          if (finish && own !== undefined) {
            own.handedTo = thread;
          }
          // A stop waits for this, so the requests are always either with this thread or on the feed for the other.
          yield* Effect.gen(function* () {
            if (target.open.tenant !== undefined) {
              postOwners = { ...postOwners, [message.id]: target.open.tenant };
              yield* PostOwnersCell.set(postOwners).pipe(
                Effect.provideService(StorageService.StorageService, storageService),
              );
            }
            yield* sessionStore.enqueueMessage(feed, message);
            post.queued = true;
            if (finish && own !== undefined) {
              own.tookOver.length = 0;
            }
          }).pipe(Effect.uninterruptible);
          Queue.offerUnsafe(wake, undefined);
          yield* arm(0);
          return finish
            ? `Thread ${thread} now has the request. You are done: say in one short sentence that it was handed over, and call no more tools.`
            : `Sent to thread ${thread}, which reads it ${when === 'now' ? 'at its next step' : 'when its current work is finished'}.`;
        }).pipe(Effect.provideContext(runtime)),
      stop: (thread) =>
        Effect.gen(function* () {
          const target = yield* findLane(thread, self);
          if (typeof target === 'string') {
            return target;
          }
          if (lanes.get(self)?.tenant !== target.open.tenant) {
            return `Thread ${thread} belongs to another agent, so this one cannot stop it.`;
          }
          yield* Deferred.succeed(target.open.stop, undefined);
          // Known only once its turn has ended: until then it may still read one.
          const lost = yield* Deferred.await(target.open.stopped);
          if (lost === undefined) {
            return `Thread ${thread} finished before it could be stopped.`;
          }
          // Claimed on waking, so of several that stop it one gets the requests, and never one stopped meanwhile itself.
          const claimed = target.open.claimed;
          target.open.claimed = true;
          if (!claimed) {
            // Its own from here on, so they go along when it hands its request over or is stopped itself.
            lanes.get(self)?.tookOver.push(...lost);
          }
          return [
            `Thread ${thread} is stopped.`,
            ...(lost.length > 0 && claimed
              ? ['Another thread stopped it too and does the requests it had taken over.']
              : lost.length > 0
                ? [
                    'It had taken over requests from other threads, which nobody answers now. Do each one yourself, ' +
                      'unless the person no longer wants it:',
                    ...lost.flatMap((post) => post.request ?? []),
                  ]
                : []),
          ].join('\n\n');
        }).pipe(Effect.provideContext(runtime)),
    });

    // One turn, answering a dequeued message or alarm (or a tool result, with none); in `thread` when it runs in a
    // light thread. Acks what it answered.
    const executeTurn = Effect.fnUntraced(function* ({
      prompt,
      dequeued,
      thread,
      tenant,
      delegation,
    }: {
      prompt: ContentBlock.Any[];
      dequeued: Message.Message | Alarm.Alarm | undefined;
      thread?: Trajectory.ThreadId;
      /** Whether the turn may delegate to subagents in background threads. */
      delegation?: boolean;
      /** Another agent sharing the chat that runs this turn; the process's own when absent. */
      tenant?: { producer: TurnProducer; model?: DXN.DXN };
    }) {
      const subagent = thread !== undefined && subagentThreads.has(thread);
      const entry: Entry =
        dequeued === undefined
          ? { kind: 'toolResult', external: false }
          : Obj.instanceOf(Message.Message, dequeued)
            ? {
                kind: 'prompt',
                // A subagent's task comes from the turn that delegated it.
                external: isUserPrompt(dequeued) && !selfQueued.has(dequeued.id) && !subagent,
                message: dequeued,
              }
            : { kind: 'alarm', external: false };
      let routed: Mode | undefined;
      for (const extension of extensions) {
        // Every extension is told of the entry; the first with an opinion decides the mode.
        const opinion = extension.route?.(entry);
        routed ??= opinion;
      }
      // Lanes run side by side, so the turn before this one says nothing about what this one has been told.
      const switched = routed !== undefined && (threading !== undefined || routed.name !== lastMode);
      // A switch tool moves the turn to another mode while it runs.
      let mode = routed;
      if (mode) {
        lastMode = mode.name;
      }
      // A subagent sees nothing of the conversation, so it has no other thread to manage.
      const lane = threading !== undefined && !subagent ? (thread ?? MAIN) : undefined;
      const laneTools = lane !== undefined ? Lanes.makeToolkit(laneControl(lane, prompt)) : undefined;
      const toolkits = [...(extensionTools ? [extensionTools] : []), ...(laneTools ? [laneTools] : [])];
      const toolGate = (tool: string) => {
        const handedTo = lane !== undefined ? lanes.get(lane)?.handedTo : undefined;
        if (handedTo !== undefined) {
          return `Thread ${handedTo} has this request now, so nothing was called. End your turn.`;
        }
        const refused = refusal(mode, tool);
        const next = refused === undefined ? switches[tool] : undefined;
        if (next !== undefined) {
          mode = next;
          lastMode = next.name;
        }
        return refused;
      };
      extensionsAsked = false;
      log('begin request', { prompt, mode: mode?.name });
      log('trace agent request begin');
      yield* Trace.write(Trace.AgentRequestBegin, {});
      const failedRequestHooks = yield* resolveRequestHooks;
      markWork('agent.turn-begin');
      // Lanes give every queued prompt a turn of its own, and a tenant's turn answers only what was addressed to
      // it, so only the process's own turn on main takes up what the reader queued while it runs. A turn in a mode
      // leaves new prompts queued, so the next turn routes them (a supervisor plans each one).
      const steerable = threading === undefined && thread === undefined && tenant === undefined && routed === undefined;
      const steered: string[] = [];
      if (dequeued !== undefined) {
        taken.add(dequeued.id);
      }
      yield* (tenant?.producer ?? session)
        .runTurn({
          prompt,
          // The turn rewrites the queued message as its own, so the sender has to travel with it.
          sender: dequeued !== undefined && Obj.instanceOf(Message.Message, dequeued) ? dequeued.sender : undefined,
          // TODO(dmaretskyi): Polling currently broken, agent relies on completion notifications being delivered.
          // toolkit: AsynchronousExectionToolkit,
          system: options.systemPrompt,
          mcpServers: options.mcpServers,
          source:
            dequeued === undefined
              ? undefined
              : Obj.instanceOf(Message.Message, dequeued)
                ? { message: dequeued.id }
                : { alarm: dequeued.id },
          model: tenant?.model ?? model,
          thread,
          delegation,
          steer: steerable ? steer(steered) : lane !== undefined ? steerLane(lane, steered) : undefined,
          ...(toolkits.length > 0 ? { toolkit: OpaqueToolkit.merge(...toolkits) } : {}),
          ...(routed !== undefined || lane !== undefined ? { toolGate } : {}),
          ...(extensions.length > 0
            ? {
                notes: (reason: 'began' | 'compacted') =>
                  reason === 'began'
                    ? Effect.succeed(routed !== undefined && switched ? [modeNote(routed)] : [])
                    : Effect.map(
                        Effect.forEach(extensions, (extension) => extension.restate ?? Effect.succeed([])),
                        (notes) => [...(mode !== undefined ? [modeNote(mode)] : []), ...notes.flat()],
                      ),
              }
            : {}),
        })
        .pipe(
          options.aroundTurn ?? ((turn) => turn),
          Effect.onExit((exit) =>
            Effect.gen(function* () {
              yield* Trace.write(Trace.AgentRequestEnd, {
                status: Exit.isSuccess(exit) ? 'success' : Exit.hasInterrupts(exit) ? 'interrupted' : 'error',
                error: Exit.isFailure(exit) ? Cause.pretty(exit.cause) : undefined,
              });
              // The failure ends the process below, skipping the reconcile, so the strategy
              // hears of it here or not at all. A stop the reader asked for is not a failure.
              const onTurnFailed = Option.isSome(strategy) ? strategy.value.onTurnFailed : undefined;
              if (Exit.isFailure(exit) && !Cause.hasInterrupts(exit.cause)) {
                // The hooks run first, since each is bounded and a strategy that stalls or dies would skip them.
                // A subagent's failure skips them: the main lane runs on and still answers or fails for itself.
                if (!(thread !== undefined && subagentThreads.has(thread))) {
                  yield* runFailedRequestHooks(failedRequestHooks);
                }
                if (onTurnFailed) {
                  yield* onTurnFailed(chat, exit.cause);
                }
              }
            }),
          ),
        );
      log('end request');
      turnRan = true;
      endHooksFired = false;
      yield* ToolResultsCell.set(toolResults);

      // The turn consumed or fired the entry when it began; recording it as acked keeps a read that
      // has not caught up with that from handing the same entry to the next wake.
      if (dequeued !== undefined) {
        yield* sessionStore.ack(feed, dequeued);
        ackedEntries = [...ackedEntries, dequeued.id];
        yield* AckedEntriesCell.set(ackedEntries);
      }
      // The prompts it took up mid-turn are consumed too, and a lagging read must not hand them out again either.
      if (steered.length > 0) {
        ackedEntries = [...ackedEntries, ...steered];
        yield* AckedEntriesCell.set(ackedEntries);
        yield* SelfWakesCell.set(selfWakes);
      }
    });

    // Skipped while another process runs the chat; one at a time, or they would take each other for that process.
    const cleaning = yield* Semaphore.make(1);
    const unlessRunElsewhere = <A, E, R>(cleanup: (hold: ChatLock.Hold) => Effect.Effect<A, E, R>) =>
      ChatLock.ifFree(chatId, cleanup).pipe(cleaning.withPermits(1));

    // Anything already pending when a harness is built for a conversation it does not resume was left by one that
    // is gone for good: stopped by the person, or dead. Redelivering it would re-run a prompt they stopped, and
    // the next thing they type would queue behind it.
    // While another process runs the chat, what is pending is its work and nothing was left behind.
    const inherited = new Set<string>([
      ...startupPending.pendingMessages.map(({ id }) => id),
      ...startupPending.unread,
    ]);
    // Drops those of `prompts` that are this device's; what the record cannot tell of is left for a later try.
    const discard = (prompts: ReadonlySet<string>) =>
      Effect.fnUntraced(function* ({ sole }: ChatLock.Hold) {
        // Any of them may be alive in another tab, so none is dropped, nor let go to run here.
        if (!sole) {
          return;
        }
        // Read again, as another process may have answered some of them since the harness was built.
        const { own, unread } = yield* sessionStore.loadOwn(feed);
        const left = own.filter(({ id }) => prompts.has(id));
        if (left.length > 0) {
          log.info('discarding queue entries left by a previous harness', { count: left.length });
          yield* Effect.forEach(left, (message) => sessionStore.ack(feed, message), { discard: true });
        }
        undecided = new Set(unread.filter((id) => prompts.has(id)));
      });
    const discardInherited = inherited.size > 0 ? Effect.asVoid(unlessRunElsewhere(discard(inherited))) : Effect.void;

    // What another process did with the prompts this one wrote is on the feed, so none of them is waited for any more.
    const seeOtherProcess = Effect.gen(function* () {
      const written = [...unseenWriteIds.keys()];
      yield* Database.flush({ disk: false, indexes: true, updates: false });
      written.forEach((id) => unseenWriteIds.delete(id));
      unseenWriteWakes = 0;
    });

    // Threads left open by a process that is gone; unless this one is known to be alone, they may be another tab's.
    // Without parallel threads too, as a turn on main may have died, or the setting have changed since.
    const endAbandoned = ({ sole }: ChatLock.Hold) =>
      sole
        ? Effect.flatMap(loadPending(), ({ pendingMessages, unread }) =>
            // One of these may be this device's, whose turn is not over but owed another run.
            unread.length > 0
              ? Effect.void
              : TrajectoryStore.endAbandonedThreads(feed, { pending: pendingMessages, policy: threadPolicy }),
          )
        : Effect.void;

    // Withdraws what was asked for up to `until`: all of this device's when no other process runs the chat, else only
    // what this process was asked, as the rest may be alive in another tab.
    const withdraw = Effect.fnUntraced(function* ({ sole }: ChatLock.Hold, until: number) {
      let pending: Message.Message[];
      if (sole) {
        const { own, unread } = yield* sessionStore.loadOwn(feed);
        pending = own;
        undecided = new Set(unread);
      } else {
        pending = (yield* loadPending()).pendingMessages.filter(({ id }) => submitted.has(id) || taken.has(id));
      }
      const left = pending.filter(({ id, created }) => !ackedEntries.includes(id) && Date.parse(created) <= until);
      for (const message of left) {
        unseenWriteIds.delete(message.id);
        // Never ends a turn of another tab that took the prompt first: the feed keeps the first of the two.
        yield* sole || taken.has(message.id)
          ? sessionStore.ack(feed, message)
          : TrajectoryStore.cancelPrompt(feed, message.id);
      }
      return [...left.map(({ id }) => id), ...(yield* withdrawUnseen(until))];
    });

    // Withdraws the prompts this process wrote that the feed does not show yet.
    const withdrawUnseen = Effect.fnUntraced(function* (until: number) {
      const { state: view } = yield* TrajectoryStore.load(feed, Reducer.thread);
      const settled = new Set<string>(view.items.filter(({ status }) => status !== 'queued').map(({ id }) => id));
      settled.forEach((id) => unseenWriteIds.delete(id));
      const unseen = [...unseenWriteIds]
        .filter(([, created]) => created <= until)
        .map(([id]) => Trajectory.EventId.make(id));
      // All at once, before the first write: from here on none of them may run.
      for (const id of unseen) {
        unseenWriteIds.delete(id);
        withdrawing.set(id, { cancelled: false });
        withdrawingWakes = 0;
      }
      // Counts where only the read is behind; the write of one that is still going out cancels it itself.
      yield* Effect.forEach(
        unseen.filter((id) => !writing.has(id)),
        (id) => TrajectoryStore.cancelPrompt(feed, id),
        { discard: true },
      );
      return unseen;
    });

    // Cancels again each withdrawn prompt that the feed shows as queued after all, and looks again for the others.
    const settleWithdrawn = Effect.gen(function* () {
      if (withdrawing.size === 0) {
        return;
      }
      withdrawingWakes++;
      const { state: view } = yield* TrajectoryStore.load(feed, Reducer.thread);
      for (const { id, status } of view.items) {
        const prompt = withdrawing.get(id);
        if (prompt === undefined) {
          continue;
        }
        if (status !== 'queued') {
          withdrawing.delete(id);
        } else if (!prompt.cancelled) {
          prompt.cancelled = true;
          yield* TrajectoryStore.cancelPrompt(feed, id);
        }
      }
    });

    // Before another tab may run the chat, as it would go on with what a person's stop cut off.
    const withdrawStopped = (hold: ChatLock.Hold, until: number) =>
      Effect.andThen(withdraw(hold, until), endAbandoned(hold));

    const setAlarm = Effect.fnUntraced(function* (at: number, message?: string) {
      const alarm = yield* sessionStore.setAlarm(feed, { wakeAt: at, message });
      // Reconciling reads the feed back through the eventually-consistent index, so a wake
      // whose record has not landed yet arms nothing and nothing looks again.
      unseenAlarms.set(alarm.id, { wakeAt: alarm.wakeAt, wakes: 0 });
      yield* reconcileAlarm;
      return wakeOf();
    });

    const submit = Effect.fnUntraced(function* ({ message, thread, self }: Input) {
      log('harness input received', { backlog: toolResults.length });
      if (self) {
        selfQueued.add(message.id);
      }
      submitted.add(message.id);
      yield* enqueue(message, thread);
      markWork('agent.prompt-queued');
      Queue.offerUnsafe(wake, undefined);
      yield* arm(0);
      return wakeOf();
    });

    const step = Effect.fnUntraced(
      function* (hold: ChatLock.Hold) {
        if (undecided.size > 0) {
          yield* discard(undecided)(hold);
        }
        // Running the prompt of an open turn again ends that turn, which may be alive in another tab.
        const readPending = loadPending({ interrupted: hold.sole });
        log('agent onAlarm fired', { backlog: toolResults.length });
        markWork('agent.wake');

        // Earliest point the agent can report to a reader who is already waiting: draining the
        // queue below reads the feed, which is itself part of the wait. Only for a wake with known
        // work — the re-check after every turn finds none, and on a hosted agent that read takes
        // long enough for the line to read as another request starting after the reply.
        const announced = toolResults.length > 0 || unseenWriteIds.size > 0;
        if (announced) {
          yield* Trace.emitRequestPhase('preparing');
        }

        for (const pid of dropReportedToolResults(toolResults, (pid) => toolCallManager.isReported(pid))) {
          log.info('skip tool result that was reported synchronously', { pid });
        }

        // Undelivered tool results drain first; then the feed queue, then a due alarm.
        const toolResult = toolResults.shift();
        let prompt: ContentBlock.Any[];
        let dequeued: Message.Message | Alarm.Alarm | undefined;
        if (toolResult !== undefined) {
          log('agent onAlarm handling', { tag: toolResult._tag });
          prompt = toolResultPrompt(toolResult);
        } else {
          const state = yield* readPending;
          markWork('agent.pending-loaded');
          // An id still in the pending set has not caught up yet; one that has left it is
          // durably acked and no longer needs remembering.
          const stillPending = new Set([
            ...state.pendingMessages.map((message) => message.id),
            ...state.pendingAlarms.map((alarm) => alarm.id),
          ]);
          const isCurrent = (id: string) => stillPending.has(id) || withdrawing.has(id);
          if (!ackedEntries.every(isCurrent)) {
            ackedEntries = ackedEntries.filter(isCurrent);
            yield* AckedEntriesCell.set(ackedEntries);
          }
          const acked = new Set(ackedEntries);
          const message = state.pendingMessages.find((candidate) => !acked.has(candidate.id));
          const dueAlarm = state.pendingAlarms.find((alarm) => alarm.wakeAt <= now() && !acked.has(alarm.id));
          // An alarm this incarnation wrote that enough reads have failed to show is gone —
          // cancelled, or delivered on an earlier wake — and must stop contributing a due
          // time, or reconciling would re-arm for it forever. Bounded by reads rather than by
          // the due time, which would drop an already-due alarm before the index caught up.
          for (const [id, entry] of unseenAlarms) {
            if (state.pendingAlarms.some((alarm) => alarm.id === id)) {
              continue;
            }
            entry.wakes++;
            if (entry.wakes >= MAX_UNSEEN_WRITE_WAKES) {
              unseenAlarms.delete(id);
            }
          }
          if (message !== undefined && threading !== undefined) {
            // Every queued prompt runs in a lane of its own, in parallel up to the limit; the scheduler
            // returns once the queue is drained and every lane has ended. Each lane forgets its own prompt's unread
            // write; one this read does not show is still owed a turn.
            unseenWriteWakes = 0;
            if (selfWakes > 0) {
              selfWakes = 0;
              yield* SelfWakesCell.set(selfWakes);
            }
            yield* Trace.emitRequestPhase('preparing');
            // No lane runs between two runs of the scheduler, so a thread still open now died with an earlier process.
            yield* endAbandoned(hold);
            yield* runLanes(
              {
                pending: Effect.map(readPending, ({ pendingMessages }) =>
                  pendingMessages.filter(
                    // A message read mid-turn stays pending until that turn ends.
                    (pending) => !ackedEntries.includes(pending.id) && !posts.get(pending.id)?.taken,
                  ),
                ),
                run: (pending, thread) => {
                  // A subagent's task is never a person's prompt, so it runs on the process's own agent, and a
                  // subagent does not delegate in turn.
                  const subagent = thread !== undefined && subagentThreads.has(thread);
                  const key: LaneKey = thread ?? MAIN;
                  const post = posts.get(pending.id);
                  // A message from another thread runs on the agent whose thread it was sent to.
                  const owner = post !== undefined ? lanes.get(key)?.tenant : addressee(pending)?.name;
                  const tenant = subagent ? undefined : owner;
                  const stop = Deferred.makeUnsafe<void>();
                  const open: OpenLane = {
                    tenant,
                    stop,
                    stopped: Deferred.makeUnsafe(),
                    began: post,
                    tookOver: post?.request !== undefined ? [post] : [],
                  };
                  lanes.set(key, open);
                  posts.delete(pending.id);
                  // Read back: the completion check need not wait for it any more.
                  unseenWriteIds.delete(pending.id);
                  // A turn on main has no light thread yet runs beside the others, so the trace names its lane
                  // after the prompt it answers.
                  return executeTurn({
                    prompt: [...pending.blocks],
                    dequeued: pending,
                    thread,
                    tenant: tenant !== undefined ? tenants.get(tenant) : undefined,
                    delegation: !subagent && tenant === undefined,
                  }).pipe(
                    Effect.provideService(Trace.CurrentThread, thread ?? pending.id),
                    Effect.orDie,
                    Effect.as(false),
                    Effect.raceFirst(Effect.as(Deferred.await(stop), true)),
                    Effect.flatMap((stopped) =>
                      Effect.gen(function* () {
                        if (stopped) {
                          log.info('thread stopped by another thread', { thread: key });
                          turnRan = true;
                          endHooksFired = false;
                          // Closes the turn as interrupted, so its prompt is not answered again.
                          yield* sessionStore.ack(feed, pending);
                          ackedEntries = [...ackedEntries, pending.id];
                          yield* AckedEntriesCell.set(ackedEntries);
                          yield* stopToolCalls(thread ?? pending.id);
                          yield* Deferred.succeed(open.stopped, yield* settlePosts(key, open));
                        }
                        yield* dropPostOwners;
                        // A thread off main ends when it merges.
                        if (key === MAIN && pendingPosts(MAIN).length === 0) {
                          lanes.delete(MAIN);
                        }
                      }),
                    ),
                    Effect.ensuring(Deferred.succeed(open.stopped, undefined)),
                  );
                },
                open: (pending) => {
                  // Sharing the chat, the process's own lanes are named after the model they run on.
                  const owner =
                    addressee(pending)?.name ??
                    threading.owner ??
                    (threading.tenants?.length
                      ? (Model.byId(model ?? Model.claudeSonnet5.id)[0]?.label ?? 'Composer')
                      : undefined);
                  return TrajectoryStore.openLightThread(feed, {
                    purpose: Transcript.titleOf(pending.blocks),
                    policy: threadPolicy,
                    ...(owner !== undefined ? { owner: { role: 'assistant', name: owner } } : {}),
                  });
                },
                merge: (thread) =>
                  Effect.suspend(() => {
                    // It still has a message to answer, in this thread.
                    if (pendingPosts(thread).length > 0) {
                      return Effect.void;
                    }
                    lanes.delete(thread);
                    return TrajectoryStore.mergeThread(feed, thread, undefined, { policy: threadPolicy });
                  }),
                posted: (pending) => {
                  const post = posts.get(pending.id);
                  return post && { taken: post.taken, ...(post.to !== MAIN ? { thread: post.to } : {}) };
                },
                forked: (pending) => TrajectoryStore.forkOf(feed, pending.id),
                interrupted: (pending) => TrajectoryStore.interruptedLane(feed, pending.id),
                delegated: (pending) =>
                  Effect.map(TrajectoryStore.delegatedThread(feed, pending.id), (thread) => {
                    if (thread !== undefined) {
                      subagentThreads.add(thread);
                    }
                    return thread;
                  }),
                waiting: Effect.map(
                  TrajectoryStore.load(feed, Reducer.thread),
                  ({ state }) =>
                    new Set(state.lanes.filter(({ status }) => status === 'waiting').map((lane) => lane.id)),
                ),
                started: (pending) =>
                  Effect.map(TrajectoryStore.load(feed, Reducer.thread), ({ state }) =>
                    state.items.some((item) => item.id === pending.id && item.status === 'consumed'),
                  ),
              },
              { ...threading, wake },
            );
            const after = yield* readPending;
            yield* reconcileAlarmWith(after);
            yield* maybeCompleteWith(after);
            return;
          } else if (message !== undefined) {
            log('agent onAlarm handling', { tag: 'message', id: message.id });
            unseenWriteIds.delete(message.id);
            unseenWriteWakes = 0;
            if (isUserPrompt(message) && selfWakes > 0) {
              selfWakes = 0;
              yield* SelfWakesCell.set(selfWakes);
            }
            dequeued = message;
            prompt = [...message.blocks];
          } else if (dueAlarm !== undefined) {
            unseenAlarms.delete(dueAlarm.id);
            if (selfWakes >= Alarm.MAX_SELF_WAKES) {
              // Spent: acked without a turn, so the loop ends here until the user prompts again.
              log.warn('agent self-wake budget spent, dropping alarm', { wakes: selfWakes });
              yield* sessionStore.ack(feed, dueAlarm);
              ackedEntries = [...ackedEntries, dueAlarm.id];
              yield* AckedEntriesCell.set(ackedEntries);
              const after = yield* readPending;
              yield* reconcileAlarmWith(after);
              yield* maybeCompleteWith(after);
              return;
            }
            selfWakes++;
            yield* SelfWakesCell.set(selfWakes);
            log('agent onAlarm self-wake', { firedAt: dueAlarm.wakeAt, wakes: selfWakes });
            dequeued = dueAlarm;
            prompt = [
              ContentBlock.Text.make({
                text: wakeUpPrompt(dueAlarm.wakeAt, dueAlarm.message ?? null, {
                  wake: selfWakes,
                  max: Alarm.MAX_SELF_WAKES,
                }),
                disposition: 'synthetic',
              }),
            ];
          } else if (unseenWriteIds.size > 0 && unseenWriteWakes < MAX_UNSEEN_WRITE_WAKES) {
            // Read-your-writes over an eventually-consistent read: this incarnation appended an
            // entry the query has not caught up to, so look again shortly rather than conclude
            // the queue is drained. Bounded, so a write that never materialises degrades to the
            // idle path instead of waking forever.
            unseenWriteWakes++;
            markWork('agent.unseen-write-retry');
            log('agent onAlarm empty queue with an unread write, waking again', {
              unseenWrites: unseenWriteIds.size,
              attempt: unseenWriteWakes,
            });
            yield* arm(UNSEEN_WRITE_RETRY_MS);
            return;
          } else if (unseenWriteIds.size > 0) {
            // Retry budget spent and a write this incarnation made is still unread. The bound
            // stops the waking, but completing here would drop that prompt for good — there is
            // no guaranteed upper bound on index lag — so the process stays resident instead,
            // to be woken by the next input or alarm.
            log.warn('agent giving up on an unread write, staying resident', {
              unseenWrites: unseenWriteIds.size,
              wakes: unseenWriteWakes,
            });
            yield* reconcileAlarmWith(state);
            return;
          } else {
            log('agent onAlarm empty queue', {});
            yield* reconcileAlarmWith(state);
            yield* maybeCompleteWith(state);
            return;
          }
        }

        if (!announced) {
          yield* Trace.emitRequestPhase('preparing');
        }

        // A prompt sent into a fork runs there, with parallel threads on or off.
        const fork =
          dequeued !== undefined && Obj.instanceOf(Message.Message, dequeued)
            ? yield* TrajectoryStore.forkOf(feed, dequeued.id)
            : undefined;
        yield* executeTurn({ prompt, dequeued, ...(fork !== undefined ? { thread: fork } : {}) });
        const after = yield* readPending;

        // Reconcile outstanding work into linked child processes (supervisor behaviour). The
        // children are linked, so their exits wake `onChildEvent` below.
        if (Option.isSome(strategy)) {
          const activeIds = new Set(delegations.map((delegation) => delegation.id));
          const pending = yield* strategy.value.reconcile(chat, activeIds);
          for (const delegation of pending) {
            const pid = yield* delegation.spawn;
            delegations.push({ pid, id: delegation.id });
            log('delegated work', { pid, id: delegation.id });
            yield* Trace.write(Trace.DelegationSpawned, { taskId: delegation.id, pid: String(pid) });
          }
          if (pending.length > 0) {
            yield* DelegationsCell.set(delegations);
          }
        }

        // Reconcile so a pending alarm (or remaining queue work) is rescheduled.
        yield* reconcileAlarmWith(after);
        yield* maybeCompleteWith(after);
      },
      Effect.orDie,
      Effect.provide(
        Layer.mergeAll(
          makeToolResolverFromOperations(),
          ToolExecutionService({
            toolCallManager,
            host,
            enableBackgrounding: options.enableToolBackgrounding ?? false,
          }),
          AsynchronousExectionToolkitLayer,
          requestModelLayer,
        ).pipe(Layer.orDie),
      ),
    );

    const childEnded = Effect.fnUntraced(function* (child: ChildId) {
      log('child exited', { child });
      const event = { pid: child };
      if (asyncHooks.includes(event.pid)) {
        const key = asyncHookKeys[event.pid];
        asyncHooks = asyncHooks.filter((pid) => pid !== event.pid);
        const { [event.pid]: _exited, ...stillRunning } = asyncHookKeys;
        asyncHookKeys = stillRunning;
        yield* AsyncHooksCell.set(asyncHooks);
        yield* AsyncHookKeysCell.set(asyncHookKeys);
        const exit = yield* host.awaitChild(event.pid).pipe(
          Effect.flatMap((exit) => exit),
          Effect.exit,
        );
        // A failed background hook is reported and dropped, like a failed inline hook.
        if (Exit.isFailure(exit)) {
          log.warn('background end-request hook failed', { pid: event.pid });
        }
        // A request that ended while this copy ran is owed its run now; started first, so the process stays
        // resident for it.
        if (key !== undefined && asyncHookReruns.includes(key)) {
          asyncHookReruns = asyncHookReruns.filter((other) => other !== key);
          yield* AsyncHookRerunsCell.set(asyncHookReruns);
          const hook = (options.hooks?.() ?? []).find((candidate) => candidate.key === key);
          if (hook) {
            yield* startAsyncHook(hook).pipe(
              Effect.catchCause((cause) =>
                Effect.sync(() =>
                  log.warn('background end-request hook failed', { operation: hook.operation.meta.key, cause }),
                ),
              ),
            );
          }
        }
        const followUp = Exit.isSuccess(exit) ? Hook.followUp(exit.value) : undefined;
        if (followUp !== undefined) {
          yield* enqueueFollowUp(followUp);
          return;
        }
        yield* maybeComplete;
        return;
      }
      {
        // A delegated sub-agent finished: read its result and hand it to the strategy (which
        // updates the work item and notifies the user). Unlike tool results, this does not
        // re-enter the turn — the supervisor folds it in out of band.
        const delegation = delegations.find((delegation) => delegation.pid === event.pid);
        if (delegation) {
          delegations = delegations.filter((other) => other.pid !== event.pid);
          yield* DelegationsCell.set(delegations);
          const exit = yield* host.awaitChild(event.pid).pipe(Effect.orDie);
          // Written beside `DelegationSpawned`, and for the same reason: the return is only
          // observable here. The child's own trace ends with its operation and says nothing
          // about reporting back, so this is what pairs an exit with the task it answers.
          const result = Exit.isSuccess(exit) ? resultPreview(exit.value) : undefined;
          yield* Trace.write(Trace.DelegationCompleted, {
            taskId: delegation.id,
            pid: String(event.pid),
            status: Exit.isSuccess(exit) ? 'success' : 'failure',
            ...(result === undefined ? {} : { result }),
          });
          if (Option.isSome(strategy)) {
            yield* strategy.value.onComplete(chat, delegation.id, exit);
            // Re-reconcile: work that was waiting on this delegation (e.g. a dependent task)
            // spawns now rather than on the next conversational turn — this is what lets a
            // batch of delegated tasks drain without further prompting.
            const activeIds = new Set(delegations.map((delegation) => delegation.id));
            const pending = yield* strategy.value.reconcile(chat, activeIds);
            for (const next of pending) {
              const pid = yield* next.spawn;
              delegations.push({ pid, id: next.id });
              log('delegated work', { pid, id: next.id });
              yield* Trace.write(Trace.DelegationSpawned, { taskId: next.id, pid: String(pid) });
            }
            if (pending.length > 0) {
              yield* DelegationsCell.set(delegations);
            }
          }
          log('delegated work completed', { pid: event.pid, id: delegation.id, success: Exit.isSuccess(exit) });
          yield* maybeComplete;
        } else if (toolCallManager.isToolCall(event.pid)) {
          const attachExit = yield* host.awaitChild(event.pid).pipe(Effect.exit);
          if (
            Exit.isFailure(attachExit) &&
            isToolResultHandled(toolResults, event.pid, (pid) => toolCallManager.isReported(pid))
          ) {
            // Completed tool children are not rehydrated on reload; this result is already queued or
            // was delivered before the interrupted turn.
            log.verbose('childEvent skipped (process gone, result already handled)', { pid: event.pid });
            return;
          }
          const result = yield* (
            Exit.isFailure(attachExit)
              ? // Unreported and unreachable: answered as an error so the call does not stay pending forever.
                Effect.failCause(attachExit.cause)
              : attachExit.value
          ).pipe(
            Effect.exit,
            Effect.map(
              Exit.match({
                onSuccess: (value): ToolResultEvent => ({
                  _tag: 'tool_result',
                  pid: event.pid,
                  result: value,
                  isError: false,
                }),
                onFailure: (cause): ToolResultEvent => ({
                  _tag: 'tool_result',
                  pid: event.pid,
                  result: Cause.pretty(cause),
                  isError: true,
                }),
              }),
            ),
          );
          toolResults.push(result);
          log('agent onChildEvent persisted tool result', { depth: toolResults.length, childPid: event.pid });
          yield* ToolResultsCell.set(toolResults);
          yield* arm(0);
          log('agent onChildEvent alarm scheduled', { depth: toolResults.length });
        } else {
          log.verbose('childEvent ignored non-tool call and not a delegation', { pid: event.pid });
          untrackedExits.add(event.pid);
        }
      }
    });

    const guard = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E | HarnessClosedError, R> =>
      Effect.suspend((): Effect.Effect<A, E | HarnessClosedError, R> =>
        closed ? Effect.fail(new HarnessClosedError()) : effect,
      );

    // Whether this process has work of its own to do, as opposed to what it finds on the feed of a chat another one runs.
    const isOwed = Effect.map(
      sessionStore.loadQueued(feed),
      (queued) =>
        toolResults.length > 0 ||
        unseenWriteIds.size > 0 ||
        queued.some(({ id }) => submitted.has(id) && !withdrawing.has(id)),
    );

    // Arms for the alarms still to come: those that are due belong to the process that runs the chat.
    const armLater = Effect.flatMap(loadPending(), ({ pendingAlarms }) =>
      reconcileAlarmWith({
        pendingMessages: [],
        pendingAlarms: pendingAlarms.filter(({ wakeAt }) => wakeAt > now()),
        unread: [],
      }),
    );

    // How this process holds the chat while it does a step.
    let holding: ChatLock.Hold | undefined;
    // A stop of the step that runs, which withdraws before it lets go of the chat.
    let stopping: Deferred.Deferred<string[]> | undefined;

    // Clears `holding` and takes the stop at once, so a stop that found the step running is always answered.
    const letGo = (hold: ChatLock.Hold, exit: Exit.Exit<unknown, unknown>) =>
      Effect.suspend(() => {
        const asked = stopping;
        holding = undefined;
        stopping = undefined;
        if (asked !== undefined) {
          return withdraw(hold, Number.POSITIVE_INFINITY).pipe(Deferred.into(asked), Effect.asVoid);
        }
        return cancelledAt !== undefined && Exit.hasInterrupts(exit) ? withdrawStopped(hold, cancelledAt) : Effect.void;
      });

    const run = Effect.fnUntraced(function* (limits: RunLimits = {}) {
      const deadline = limits.time === undefined ? undefined : now() + Duration.toMillis(limits.time);
      const halt = stopped;
      let steps = 0;
      const isLate = () => deadline !== undefined && now() >= deadline;
      while (true) {
        // The wake this call answers is the one its own work leaves, so the one that brought it here is spent.
        wakeAt = undefined;
        settled = false;
        const work = (hold: ChatLock.Hold) =>
          Effect.suspend(() => {
            // The limit may have passed while another process had the chat; the first step runs whatever it is.
            if (waited && isLate()) {
              return arm(0);
            }
            return Effect.suspend(() => {
              holding = hold;
              return step(hold);
            }).pipe(Effect.onExit((exit) => letGo(hold, exit)));
          });
        let waited = false;
        const claim = Effect.gen(function* () {
          yield* settleWithdrawn;
          if (Option.isSome(yield* ChatLock.ifFree(chatId, work))) {
            return;
          }
          // Another process has the chat, unless it was a cleanup of this one.
          yield* cleaning.withPermits(1)(Effect.void);
          if (yield* isOwed) {
            waited = true;
            yield* ChatLock.exclusive(chatId, work, seeOtherProcess);
          } else if (Option.isNone(yield* ChatLock.ifFree(chatId, work))) {
            log('another process runs the chat, leaving its work to it');
            yield* armLater;
          }
        });
        const interrupted = yield* claim.pipe(
          Effect.as(false),
          Effect.raceFirst(Effect.as(Deferred.await(halt), true)),
        );
        if (interrupted) {
          return { settled: false } satisfies Wake;
        }
        steps++;
        const due = wakeAt !== undefined && wakeAt <= now();
        const spent = (limits.steps !== undefined && steps >= limits.steps) || isLate();
        if (!due || spent) {
          return wakeOf();
        }
      }
    });

    const childExited = Effect.fnUntraced(function* (child: ChildId) {
      yield* childEnded(child);
      return wakeOf();
    });

    // Ends what is running and withdraws what no turn has taken, so nothing the person stopped runs later.
    const stop = Effect.gen(function* () {
      const asked = holding !== undefined ? (stopping ??= Deferred.makeUnsafe()) : undefined;
      yield* Deferred.succeed(stopped, undefined);
      stopped = yield* Deferred.make<void>();
      const withdrawAll = (hold: ChatLock.Hold) => withdraw(hold, Number.POSITIVE_INFINITY);
      const withdrawn =
        asked !== undefined
          ? yield* Deferred.await(asked)
          : (Option.getOrElse(yield* unlessRunElsewhere(withdrawAll), () => undefined) ??
            (yield* withdrawAll({ sole: false })));
      ackedEntries = [...ackedEntries, ...withdrawn];
      yield* AckedEntriesCell.set(ackedEntries);
      // The messages between threads were withdrawn with the rest, and the lanes they name have ended.
      posts.clear();
      lanes.clear();
      yield* dropPostOwners;
      const children = [...toolCallManager.unreported(), ...asyncHooks, ...delegations.map(({ pid }) => pid)];
      yield* Effect.forEach(children, (child) => host.stopChild(child), { discard: true });
      toolResults = [];
      yield* ToolResultsCell.set(toolResults);
      // Once the turns it interrupts have let go of the chat.
      yield* ChatLock.exclusive(chatId, endAbandoned, Effect.void).pipe(Effect.forkIn(scope));
      // What the stopped work asked for is gone; a prompt sent while the stop ran, or still to withdraw, is not.
      wakeAt = unseenWriteIds.size > 0 ? now() : isWithdrawing() ? now() + UNSEEN_WRITE_RETRY_MS : undefined;
      settled = false;
      return withdrawn;
    });

    const close = Effect.gen(function* () {
      if (closed) {
        return;
      }
      closed = true;
      // Asked for but never begun, or cut off while another process had the chat, which would answer it.
      if (cancelledAt !== undefined) {
        yield* withdraw({ sole: false }, cancelledAt);
      }
      yield* Scope.close(scope, Exit.void);
    });

    // A process revived with nothing to go on with would otherwise show the turns and threads cut off with it as running.
    const { state: revived } = yield* TrajectoryStore.load(feed, Reducer.thread);
    const { state: revivedSession } = yield* TrajectoryStore.load(feed, Reducer.session);
    if (
      revivedSession.turns.length > 0 ||
      revived.lanes.some(({ kind, status }) => kind !== 'fork' && (status === 'running' || status === 'waiting'))
    ) {
      yield* unlessRunElsewhere(endAbandoned).pipe(Effect.forkIn(scope));
    }

    return {
      submit: (input) => guard(submit(input)),
      setAlarm: (at, message) => guard(setAlarm(at, message)),
      run: (limits) => guard(run(limits)),
      childExited: (child) => guard(childExited(child)),
      stop: guard(stop),
      close,
      discardInherited: guard(discardInherited),
      wake: wakeOf,
    };
  });

interface ToolExecutionServiceOptions {
  /**
   * If true, tool calls that exceed `backgroundThreshold` are detached and the agent is told
   * the call is running in the background. If false, the executor always blocks on the call.
   */
  enableBackgrounding: boolean;

  /**
   * Threshold after which the tool execution is placed in the background.
   * Ignored when `enableBackgrounding` is false.
   */
  // TODO(dmaretskyi): Tool annotation to never run in background.
  backgroundThreshold?: Duration.Duration;

  toolCallManager: ToolCallManager;

  host: Host;
}

const ToolResultEvent = Schema.TaggedStruct('tool_result', {
  pid: Process.ID,
  result: Schema.Unknown,
  isError: Schema.Boolean,
});
/** Exported so the pure queue/prompt helpers below can be exercised without spawning an agent. */
export type ToolResultEvent = Schema.Schema.Type<typeof ToolResultEvent>;

const ToolResultsCell = StorageService.cell(
  Schema.fromJsonString(Schema.Array(ToolResultEvent).pipe(Schema.mutable)),
  'toolResults',
).pipe(StorageService.withDefault(() => []));

/**
 * Tracks delegated sub-agent child processes (pid -> correlation id) so that, after a hibernation,
 * a delegated child's exit can be matched back to the work it was fulfilling.
 */
const Delegation = Schema.Struct({ pid: Process.ID, id: Schema.String }).mapFields(Struct.map(Schema.mutableKey));
type Delegation = Schema.Schema.Type<typeof Delegation>;

const DelegationsCell = StorageService.cell(
  Schema.fromJsonString(Schema.Array(Delegation).pipe(Schema.mutable)),
  'delegations',
).pipe(StorageService.withDefault(() => []));

/** Keys of the end-request hooks the current request runs, snapshotted when it began. */
const RequestHooksCell = StorageService.cell(
  Schema.fromJsonString(Schema.Array(Schema.String).pipe(Schema.mutable)),
  'requestHooks',
).pipe(StorageService.withDefault(() => []));

/** Pids of background ({@link Hook.Definition.async}) end-request hooks the process is waiting on. */
const AsyncHooksCell = StorageService.cell(
  Schema.fromJsonString(Schema.Array(Process.ID).pipe(Schema.mutable)),
  'asyncHooks',
).pipe(StorageService.withDefault(() => []));

/** The hook key each running background hook's pid runs; a pid recorded before this cell existed has none. */
const AsyncHookKeysCell = StorageService.cell(
  Schema.fromJsonString(Schema.Record(Process.ID, Schema.String)),
  'asyncHookKeys',
).pipe(StorageService.withDefault(() => ({})));

/** Keys of background hooks owed one more run, started when their running copy exits. */
const AsyncHookRerunsCell = StorageService.cell(
  Schema.fromJsonString(Schema.Array(Schema.String).pipe(Schema.mutable)),
  'asyncHookReruns',
).pipe(StorageService.withDefault(() => []));

/**
 * Ids of queue entries this process has ACKED, held until the ack is visible in the feed read.
 *
 * The ack is a feed append and a hosted process reads the feed back through the eventually
 * consistent space index, so `loadPending` keeps returning an entry whose ack has not landed yet —
 * and `loadPending` deliberately includes in-flight entries, so that an interrupted turn is
 * redelivered. Without this the two combine into a redelivery loop: the agent re-runs the same turn
 * on every wake, forever. Durable rather than in-memory because the isolate does not survive
 * between turns, and pruned as soon as the entry leaves the pending set, so it cannot grow
 * unbounded.
 *
 * This does NOT weaken at-least-once delivery: an entry is recorded only after its turn ran, which
 * is the same point the ack is written, so a crash before that still redelivers.
 */
const AckedEntriesCell = StorageService.cell(
  Schema.fromJsonString(Schema.Array(Schema.String).pipe(Schema.mutable)),
  'ackedEntries',
).pipe(StorageService.withDefault(() => []));

/** Alarms that have woken the agent since the last user prompt; bounded by {@link Alarm.MAX_SELF_WAKES}. */
const SelfWakesCell = StorageService.cell(Schema.fromJsonString(Schema.Number), 'selfWakes').pipe(
  StorageService.withDefault(() => 0),
);

/** The agent each unread message to another agent's thread is for, by message id. */
const PostOwnersCell = StorageService.cell(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)),
  'postOwners',
).pipe(StorageService.withDefault(() => ({})));

/** The lane of the turn on main, which has no thread of its own. */
const MAIN = 'main';

type LaneKey = Trajectory.ThreadId | typeof MAIN;

type OpenLane = {
  /** The agent sharing the chat that runs it; the process's own when absent. */
  readonly tenant?: string;
  /** Completed to stop its turn. */
  readonly stop: Deferred.Deferred<void>;
  /** Completed once its turn has ended: with the requests it leaves unanswered, or nothing when it was not stopped. */
  readonly stopped: Deferred.Deferred<Post[] | undefined>;
  /** A thread that stopped it has been given those requests. */
  claimed?: boolean;
  /** The thread that took over its request, after which its turn may only end. */
  handedTo?: string;
  /** The message from another thread its turn began with; also in `tookOver` when it handed over a request. */
  readonly began?: Post;
  /** The requests handed over to it that its turn took up, and those of threads it stopped. */
  readonly tookOver: Post[];
};

/** A message one thread sent another. */
type Post = {
  readonly to: LaneKey;
  readonly when: Lanes.Delivery;
  readonly message: Message.Message;
  /** The request it hands over, in the person's words; absent for a mere message. */
  readonly request?: string;
  /** On the feed, so a turn can consume it. */
  queued: boolean;
  /** Read by the running turn of the thread it was sent to. */
  taken: boolean;
};

const toMessage = (item: Reducer.ThreadItem): Message.Message =>
  Message.make({ sender: TrajectoryStore.toActor(item.sender), blocks: [...item.blocks] });

/** A prompt someone typed, as opposed to one the system wrote (a report, a tool result). */
const isUserPrompt = (message: Message.Message): boolean =>
  message.sender.role === 'user' &&
  message.blocks.some((block) => block._tag === 'text' && block.disposition !== 'synthetic');

const ToolCallState = Schema.Struct({
  activeCalls: Schema.Array(
    Schema.Struct({
      pid: Process.ID,
      // Whether the result was reported to the agent.
      reported: Schema.Boolean,
    }).mapFields(Struct.map(Schema.mutableKey)),
  ).pipe(Schema.mutable),
});
interface ToolCallState extends Schema.Schema.Type<typeof ToolCallState> {}

// Id's of processes who's results were already submitted to the agent.
const ToolCallStateCell = StorageService.cell(
  Schema.fromJsonString(ToolCallState.mapFields(Struct.map(Schema.mutableKey))),
  'toolCallState',
).pipe(StorageService.withDefault(() => ({ activeCalls: [] })));

class ToolCallManager {
  #storageService: StorageService.Service;
  #state: ToolCallState = { activeCalls: [] };
  /** The lane each unreported call was made in. In memory: a lane does not outlive the harness. */
  readonly #threads = new Map<Process.ID, string>();

  constructor(storageService: StorageService.Service) {
    this.#storageService = storageService;
  }

  load() {
    return Effect.gen({ self: this }, function* () {
      this.#state = yield* ToolCallStateCell.get;
    }).pipe(Effect.provideService(StorageService.StorageService, this.#storageService));
  }

  /** `thread` is the {@link Trace.CurrentThread} the call was made in. */
  beginCall(pid: Process.ID, thread?: string) {
    return Effect.gen({ self: this }, function* () {
      if (thread !== undefined) {
        this.#threads.set(pid, thread);
      }
      this.#state.activeCalls.push({ pid, reported: false });
      yield* ToolCallStateCell.set(this.#state);
    }).pipe(Effect.provideService(StorageService.StorageService, this.#storageService));
  }

  markAsReported(pid: Process.ID) {
    return Effect.gen({ self: this }, function* () {
      const call = this.#state.activeCalls.find((call) => call.pid === pid);
      if (!call) {
        return;
      }
      call.reported = true;
      this.#threads.delete(pid);
      yield* ToolCallStateCell.set(this.#state);
    }).pipe(Effect.provideService(StorageService.StorageService, this.#storageService));
  }

  isToolCall(pid: Process.ID): boolean {
    return this.#state.activeCalls.some((call) => call.pid === pid);
  }

  isReported(pid: Process.ID) {
    return this.#state.activeCalls.some((call) => call.pid === pid && call.reported);
  }

  /** The calls whose results have not reached the agent; with `thread`, only those made in it. */
  unreported(thread?: string): Process.ID[] {
    return this.#state.activeCalls
      .filter((call) => !call.reported && (thread === undefined || this.#threads.get(call.pid) === thread))
      .map((call) => call.pid);
  }

  /** True while a tool-call result has not yet been delivered back to the agent turn. */
  hasPendingToolResults(): boolean {
    return this.#state.activeCalls.some((call) => !call.reported);
  }

  /**
   * Clears reported flags for tool calls that still have a pending queue entry.
   * After reload the in-flight createRequest is gone, so those results must be redelivered via onAlarm.
   */
  reconcileWithInputQueue(queue: readonly ToolResultEvent[]) {
    return Effect.gen({ self: this }, function* () {
      let changed = false;
      for (const item of queue) {
        const call = this.#state.activeCalls.find((entry) => entry.pid === item.pid);
        if (call?.reported) {
          call.reported = false;
          changed = true;
          log('reconcile queued tool result', { pid: item.pid });
        }
      }
      if (changed) {
        yield* ToolCallStateCell.set(this.#state);
      }
    }).pipe(Effect.provideService(StorageService.StorageService, this.#storageService));
  }
}

export type AgentIdleSnapshot = {
  toolResults: readonly ToolResultEvent[];
  pendingMessages: readonly Message.Message[];
  // A future alarm counts as pending work: the process must stay alive to fire it.
  pendingAlarms: readonly Alarm.Alarm[];
  delegations: readonly Delegation[];
  // Only the pending-results check is consulted, so the predicate stays decoupled from the rest of
  // the ToolCallManager surface (and is trivially stubbable in tests).
  toolCallManager: Pick<ToolCallManager, 'hasPendingToolResults'>;
};

/** True while the agent still has queued work, a pending alarm, subprocesses, or undelivered tool results. */
export const isAgentWorkPending = ({
  toolResults,
  pendingMessages,
  pendingAlarms,
  delegations,
  toolCallManager,
}: AgentIdleSnapshot): boolean =>
  toolResults.length > 0 ||
  pendingMessages.length > 0 ||
  pendingAlarms.length > 0 ||
  delegations.length > 0 ||
  toolCallManager.hasPendingToolResults();

/**
 * Whether a tool call's result is already accounted for — queued for the next turn or delivered to the
 * agent — so a finished child that can no longer be reattached needs no answer of its own.
 */
export const isToolResultHandled = (
  queue: readonly ToolResultEvent[],
  pid: Process.ID,
  isReported: (pid: Process.ID) => boolean,
): boolean => queue.some((item) => item.pid === pid) || isReported(pid);

/**
 * Discards tool results at the head of the queue whose values already reached the agent.
 *
 * A tool that returned inside its turn is reported synchronously AND left queued; after a reload the
 * queue is replayed, so without this the model would be handed a result it has already seen. Only the
 * head is examined: a result further back belongs to a turn that has not run yet.
 *
 * Mutates `queue` and returns the pids dropped, so the caller owns the logging.
 */
export const dropReportedToolResults = (
  queue: ToolResultEvent[],
  isReported: (pid: Process.ID) => boolean,
): readonly Process.ID[] => {
  const dropped: Process.ID[] = [];
  while (queue.length > 0) {
    const head = queue[0];
    if (!isReported(head.pid)) {
      break;
    }
    queue.shift();
    dropped.push(head.pid);
  }
  return dropped;
};

/**
 * Renders a recovered tool result as the next turn's prompt: a synthetic `<result pid=N>` TEXT block
 * rather than a tool-result part, because the request it belonged to is gone and its tool-call id
 * cannot be answered. `disposition: 'synthetic'` keeps it out of the user-visible transcript.
 */
export const toolResultPrompt = (event: ToolResultEvent): ContentBlock.Any[] => [
  ContentBlock.Text.make({
    text: event.isError
      ? toolErrorResponse(event.pid, String(event.result))
      : toolResultResponse(event.pid, event.result),
    disposition: 'synthetic',
  }),
];

//
// Alarms.
//

/**
 * Computes the timeout to pass to `ctx.setAlarm`, reconciling pending queue work with the earliest
 * pending feed alarm. Returns `null` when no alarm should be scheduled (process can go idle).
 */
export const computeAlarmDelay = ({
  hasPendingWork,
  wakeAt,
  now,
}: {
  hasPendingWork: boolean;
  wakeAt: number | null;
  now: number;
}): number | null => {
  if (hasPendingWork) {
    return 0;
  }
  if (wakeAt != null) {
    return Math.max(0, wakeAt - now);
  }
  return null;
};

/**
 * Prompt delivered to the agent when a self-scheduled alarm fires. When the alarm carried a
 * reminder message it is surfaced verbatim, otherwise a generic continuation prompt is used.
 * Exported so the prompt shape stays pinned by tests without spawning an agent.
 */
export const wakeUpPrompt = (
  firedAt: number,
  message: string | null,
  budget?: { wake: number; max: number },
): string => {
  const fired = `Scheduled alarm fired (it was set for ${new Date(firedAt).toISOString()}).`;
  const body = message ?? 'Continue with whatever you intended to do when you scheduled this wake-up.';
  const limit =
    budget == null
      ? undefined
      : budget.wake >= budget.max
        ? `This is self-wake ${budget.wake} of ${budget.max}: further alarms will not wake you until the user writes again, so finish or report where you are now.`
        : `This is self-wake ${budget.wake} of ${budget.max} before the user must write again.`;
  return [fired, body, limit].filter((line) => line != null).join('\n');
};

const ToolExecutionService = ({
  enableBackgrounding,
  backgroundThreshold = Duration.seconds(1),
  toolCallManager,
  host,
}: ToolExecutionServiceOptions) =>
  makeToolExecutionService({
    invoke: (tool, input) =>
      Effect.gen(function* () {
        const operationDef = getOperationFromTool(tool).pipe(Option.getOrThrow);
        log('invoking operation', { operationDef, input });
        const thread = yield* Trace.CurrentThread;
        // Uninterruptible: a child nobody recorded could not be stopped with its turn.
        const pid = yield* host.spawnChild(operationDef, input).pipe(
          Effect.tap((pid) => {
            markWork('tool.spawned');
            return toolCallManager.beginCall(pid, thread);
          }),
          Effect.uninterruptible,
        );
        markWork('tool.call-recorded');
        log('invoked operation', { operationDef, input, pid });

        const awaitWithReport = host.awaitChild(pid).pipe(
          Effect.orDie,
          Effect.tap(() => toolCallManager.markAsReported(pid)),
        );
        const result = enableBackgrounding
          ? yield* awaitWithReport.pipe(
              Effect.timeout(backgroundThreshold),
              Effect.catchTag('TimeoutError', () =>
                Effect.succeed(Exit.succeed(toolIsRunningInBackgroundResponse(pid))),
              ),
            )
          : yield* awaitWithReport;
        markWork('tool.settled');
        log('result', { result });
        return yield* result;
      }),
  });

class AsynchronousExectionToolkit extends Toolkit.make(
  Tool.make('poll-tools', {
    description: trim`
      Poll tool calls running in the background.
      Set wait to true to wait for the tool call to complete before returning.
      Only set wait to true if you dont have other tasks to perform in parallel.
      Set an appropriate timeout to avoid waiting forever.
      You will also be notified about the job completion separatelly, so you do not always need to inspect the job if you dont need the result right now.
    `,
    parameters: Schema.Struct({
      ids: Schema.Array(Schema.String).annotate({
        description: 'The IDs of the jobs to inspect.',
      }),
      wait: Schema.optional(Schema.Boolean).annotate({
        description: 'Whether to wait for the tool call to complete before returning.',
        default: false,
      }),
      timeout: Schema.optional(Schema.Number).annotate({
        description:
          'Maximum time to wait for the job to complete. If the job does not complete within the timeout, the current state is returned.',
        default: 10_000,
      }),
    }),
  }),
) {}

// TODO(dmaretskyi): Currently broken: polling a completed process returns interruped error.
const AsynchronousExectionToolkitLayer = AsynchronousExectionToolkit.toLayer(
  Effect.gen(function* () {
    const manager = yield* Process.ManagerService;
    return {
      'poll-tools': ({ ids, wait, timeout = 10_000 }) =>
        Effect.gen(function* () {
          return yield* Effect.forEach(ids, (pid) =>
            Effect.gen(function* () {
              const attached = yield* manager.attach<unknown, unknown>(Process.ID.make(pid)).pipe(Effect.exit);
              if (Exit.isFailure(attached)) {
                return `Process not found: ${pid}`;
              }
              return yield* Process.awaitOutput(attached.value).pipe(
                Effect.exit,
                Effect.timeout(Duration.millis(timeout)),
                Effect.map(
                  Exit.match({
                    onSuccess: (value) => toolResultResponse(pid, value),
                    onFailure: (cause) => toolErrorResponse(pid, Cause.pretty(cause)),
                  }),
                ),
                Effect.catchTag('TimeoutError', () => Effect.succeed(`Process still running: ${pid}`)),
              );
            }),
          );
        }),
    };
  }),
);

/**
 * Instructs model that the tool is running in the background.
 */
const toolIsRunningInBackgroundResponse = (pid: Process.ID) =>
  `Tool is running in the background (id=${pid}); wait for the completion notification to get the result.`;
// `Tool is running in the background (id=${pid}); use ${AsynchronousExectionToolkit.tools['poll-tools'].name} to get the result.`;

const toolResultResponse = (pid: string, value: unknown) => `<result pid=${pid}>${JSON.stringify(value)}</result>`;

const toolErrorResponse = (pid: string, cause: string) => `<error pid=${pid}>${cause}</error>`;
