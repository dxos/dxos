//
// Copyright 2026 DXOS.org
//

import * as Tool from 'effect/ai/Tool';
import * as Toolkit from 'effect/ai/Toolkit';
import * as Cause from 'effect/Cause';
import * as Clock from 'effect/Clock';
import * as DateTime from 'effect/DateTime';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Queue from 'effect/Queue';
import * as Schema from 'effect/Schema';
import * as Struct from 'effect/Struct';

import { AiService, Model, OpaqueToolkit } from '@dxos/ai';
import {
  Alarm,
  type PendingState,
  SessionStore,
  TrajectoryStore,
  getOperationFromTool,
  makeToolExecutionService,
  makeToolResolverFromOperations,
} from '@dxos/assistant';
import { OperationProcess } from '@dxos/compute-runtime';
import * as Agent from '@dxos/compute/Agent';
import * as Credential from '@dxos/compute/Credential';
import * as Hook from '@dxos/compute/Hook';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as Reducer from '@dxos/compute/Reducer';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Skill from '@dxos/compute/Skill';
import * as SqlService from '@dxos/compute/SqlService';
import * as StorageService from '@dxos/compute/StorageService';
import * as Trace from '@dxos/compute/Trace';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Annotation, Database, Feed, Filter, Obj, Ref, Registry } from '@dxos/echo';
import { DXN } from '@dxos/keys';
import { log } from '@dxos/log';
import { Actor, ContentBlock, Message } from '@dxos/types';
import { markWork, trim } from '@dxos/util';

import { mcpServerTypes } from '../mcp-server-types.ts';
import { type DelegationStrategy } from './delegation-strategy.ts';
import { type McpEndpointOf, loadMcpServers } from './mcp-servers.ts';
import { type SessionControlRpc, SessionControlRpcs } from './session-control.ts';
import { type ThreadingOptions, runLanes, tenantOf } from './thread-scheduler.ts';
import { type MakeTurnProducer, type TurnProducer, makeAiSessionTurnProducer } from './turn-producer.ts';
import { withTurnStatus } from './turn-status.ts';

export interface SessionProcessOptions {
  // TODO(burdon): Instructions?
  systemPrompt?: string;

  /**
   * Produces each turn. Defaults to {@link makeAiSessionTurnProducer}; substituting it swaps the
   * engine (e.g. a Claude Agent SDK host) while leaving the queue, alarms, redelivery, delegation
   * and hydration around it untouched.
   */
  makeTurnProducer?: MakeTurnProducer;

  /** Model used when the chat the process is bound to has not selected one. */
  defaultModel?: DXN.DXN;

  /**
   * Stay resident (IDLE) once the work is done rather than succeeding, so the next prompt lands on this
   * process instead of a new one. For a host where a spawn is expensive — on EDGE it is a fresh Durable
   * Object that opens the space and loads the toolkit before the turn can start.
   * @default false
   */
  resident?: boolean;

  /**
   * The catalog's shared model ids are served by several providers, so resolution needs the provider
   * alongside the id; without it a local model id cannot be claimed by any resolver.
   */
  provider?: DXN.DXN;

  /**
   * If true, long-running tool calls are moved to the background after `backgroundThreshold`
   * and the agent is notified asynchronously when they complete.
   *
   * Currently unstable — disabled by default.
   * @default false
   */
  enableToolBackgrounding?: boolean;

  /**
   * When provided, the agent acts as a supervisor: after each turn it delegates outstanding work to
   * linked child processes and folds their results back into the conversation on completion. Absent
   * (the default) the process behaves as a plain conversational agent.
   */
  delegationStrategy?: DelegationStrategy;

  /**
   * Light threads: read when the process spawns; when it returns options, a prompt that arrives while a turn runs
   * opens a light thread and runs in parallel instead of waiting (see `trajectory/LIGHT-THREADS.mdl`).
   */
  threading?: () => ThreadingOptions | undefined;

  /**
   * The MCP server a connection exposes. Defaults to the endpoint the connection stores itself, which
   * only a custom MCP connection has; a host that knows the connector registry resolves the rest.
   */
  mcpEndpoint?: McpEndpointOf;

  /**
   * The lifecycle hooks this host can run. Which of them a request runs is up to the space's and the
   * instructions' {@link Hook.SettingsAnnotation}, resolved when the request begins.
   */
  hooks?: () => readonly Hook.Definition[];
}

export const SESSION_PROCESS_KEY = 'org.dxos.testing.process.agent';

/** `SpaceProperties` (`@dxos/client-protocol`), by typename: the space's hook settings are on it. */
const SPACE_PROPERTIES_TYPENAME = 'org.dxos.type.spaceProperties';

const AgentPrompt = Schema.Union([Schema.String, Schema.Array(ContentBlock.Any)]);

/**
 * Who sent a prompt: the plain-data subset of `Actor`, since the input crosses a JSON boundary
 * (EDGE decodes it with the schema's type side) where a `Ref` cannot be supplied.
 */
const AgentInputSender = Actor.Actor.mapFields(Struct.pick(['role', 'name', 'identityDid', 'email']));

/**
 * Input accepted by {@link SessionProcess}: a bare prompt, or a prompt attributed to a sender (e.g. a
 * relayed Discord author) whose identity the appended `Message` records.
 */
export const AgentInput = Schema.Union([
  AgentPrompt,
  Schema.Struct({
    prompt: AgentPrompt,
    sender: Schema.optional(AgentInputSender),
    /** Foreign identity and other source metadata copied onto the message (e.g. `{ discord: { userId } }`). */
    properties: Schema.optional(Schema.Record(Schema.String, Schema.Any)),
    /** The fork the prompt goes into; main when absent. */
    thread: Schema.optional(Trajectory.ThreadId),
  }),
]);

export type AgentInput = Schema.Schema.Type<typeof AgentInput>;

/** The fork an input is sent into, when it names one. */
export const inputThread = (input: AgentInput): Trajectory.ThreadId | undefined =>
  typeof input === 'object' && 'prompt' in input ? input.thread : undefined;

/** Builds the feed message for an input; the sender defaults to the plain user role. */
export const makeInputMessage = (input: AgentInput): Message.Message => {
  const { prompt, sender, properties } =
    typeof input === 'object' && 'prompt' in input
      ? input
      : { prompt: input, sender: undefined, properties: undefined };
  const blocks = typeof prompt === 'string' ? [ContentBlock.Text.make({ text: prompt })] : [...prompt];
  return Message.make({ sender: { role: 'user', ...sender }, blocks, properties });
};

/**
 * A process that can run a chat in place of {@link SessionProcess}: it takes the same input and serves
 * the same {@link SessionControlRpcs}, so a session drives it without knowing which one it is. Its
 * requirements are its own; the host resolves them when it spawns the process.
 */
export type SessionProcessDefinition = Operation.Durable<AgentInput, void, any, SessionControlRpc>;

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
 * Hosts a persistent, suspendible AiAgent that can process a number of prompts.
 * The process target is a queue DXN string.
 */
export const SessionProcess = (options: SessionProcessOptions) =>
  Operation.makeDurable({
    key: SESSION_PROCESS_KEY,
    input: AgentInput,
    output: Schema.Void,
    // The conversation's own data model. `SessionStore` reads the queue with a TYPED query
    // (`Filter.type(Message)`/`Filter.type(Alarm)`), so without these registered every read comes
    // back empty on a host that did not happen to register them itself: the prompt appends fine and
    // the agent then finds nothing to do. `Chat`/`Feed` are resolved by DXN at startup.
    // `AiContext.Binding` and `Skill` belong here for the same reason the rest do: the host
    // registers exactly these with the process's database, and a typed query for a type it does
    // not know matches nothing. Without them a hosted agent reads its own skill bindings back
    // empty and runs every turn with an EMPTY TOOLKIT — the model can only answer in prose.
    // `mcpServerTypes` (bindings among them) are read each turn to connect the MCP servers.
    types: [Agent.Session, Feed.Feed, ...TrajectoryStore.types, Skill.Skill, ...mcpServerTypes],
    services: [
      Database.Service,
      OpaqueToolkit.OpaqueToolkitProvider,
      Operation.Service,
      Registry.Service,
      StorageService.StorageService,
      Process.ManagerService,
      OperationHandlerSet.OperationHandlerProvider,
      AiService.AiService,
      // Needed in the fiber's context — `Header.byokLayer`'s per-request callback reads it.
      Credential.CredentialsService,
      // Bound to this process: code-mode `eval` resolves a service no operation exposes with `ServiceBroker.get`.
      ServiceBroker.ServiceBroker,
    ],
    // Where the host has one, `TrajectoryCache` keeps its checkpoints there, shared with the chat UI on this device.
    optionalServices: [SqlService.SqlService],
    rpcs: SessionControlRpcs,
  }).pipe(
    Operation.withDurableHandler((ctx) =>
      Effect.gen(function* () {
        const chatDxn = Annotation.getDictionary(ctx.params.annotations, Process.TargetAnnotation).pipe(
          Option.getOrUndefined,
        );
        if (chatDxn == null) {
          return yield* Effect.die(new Error('Agent executable requires spawn options.target set to a Chat DXN.'));
        }
        // The process is bound to the chat, not to its feed: the queue, the steering instructions
        // and the checklist are all read from the chat, and a rehydrated process recovers them by
        // re-reading it rather than from spawn annotations.
        const chat = yield* Database.resolve(chatDxn, Agent.Session).pipe(Effect.orDie);
        const feed = yield* Database.load(chat.feed).pipe(Effect.orDie);
        // A broken instructions ref degrades to an unsteered session rather than failing the process.
        const instructions = chat.instructions
          ? yield* Database.load(chat.instructions).pipe(Effect.orElseSucceed(() => undefined))
          : undefined;
        const runtime = yield* Effect.context<Database.Service>();
        const makeTurnProducer = options.makeTurnProducer ?? makeAiSessionTurnProducer;
        // Scoped acquisition: the producer's teardown registers with this process's scope.
        const session = yield* makeTurnProducer({
          chat,
          feed,
          runtime,
          instructions: instructions ? [instructions] : [],
        });
        const sessionStore = new SessionStore();
        const threading = options.threading?.();
        const threadPolicy: TrajectoryStore.ThreadPolicy = {
          ...TrajectoryStore.DEFAULT_THREAD_POLICY,
          ...threading?.policy,
        };
        // Agents sharing the chat, each with its own producer; built up front so their teardown joins the process scope.
        const tenants = new Map<string, { producer: TurnProducer; model?: DXN.DXN }>();
        for (const tenant of threading?.tenants ?? []) {
          tenants.set(tenant.name, {
            producer: yield* tenant.makeTurnProducer({
              chat,
              feed,
              runtime,
              instructions: instructions ? [instructions] : [],
            }),
            model: tenant.model,
          });
        }
        // Prompts this process queued for itself (a hook or tool continuing its work): they run on the process's own
        // agent whatever they say, so agents sharing the chat can never prompt one another and run off talking.
        const selfQueued = new Set<string>();
        const addressee = (message: Message.Message) =>
          selfQueued.has(message.id) ? undefined : tenantOf(message, threading?.tenants);
        // Signals the lane scheduler that a prompt was queued while it runs; the alarm that also fires waits its turn.
        const wake = yield* Queue.sliding<void>(1);
        // Threads running a delegated subagent's task, as the lane scheduler found them.
        const subagentThreads = new Set<Trajectory.ThreadId>();
        // KV holds only undelivered tool results; queued prompts and alarms live in the feed via
        // `sessionStore`.
        let toolResults: ToolResultEvent[] = [...(yield* ToolResultsCell.get)];
        let ackedEntries: string[] = [...(yield* AckedEntriesCell.get)];
        let selfWakes = yield* SelfWakesCell.get;
        const storageService = yield* StorageService.StorageService;
        const toolCallManager = new ToolCallManager(storageService);
        yield* toolCallManager.load();

        // Read time from the ambient Effect Clock so alarm scheduling and the due-check stay
        // consistent (and both honor a TestClock under tests).
        const clock = yield* Clock.Clock;
        const now = () => clock.currentTimeMillisUnsafe();

        // Queued tool results were never consumed by onAlarm — reported flags from the synchronous
        // execution path are stale after reload and would cause onAlarm to drop them.
        yield* toolCallManager.reconcileWithInputQueue(toolResults);

        // Alarms written by this incarnation, keyed by id, until a read confirms the index has them.
        // `wakes` counts reads that did not show the alarm, which is what distinguishes an index
        // still catching up from one that is gone — a due time cannot: an alarm set for an instant
        // already past reads as "due" on the very first look, before the index has had any chance.
        const unseenAlarms = new Map<string, { wakeAt: number; wakes: number }>();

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
          ];
          const delay = computeAlarmDelay({
            hasPendingWork: toolResults.length > 0 || state.pendingMessages.length > 0,
            wakeAt: wakeAts.length > 0 ? Math.min(...wakeAts) : null,
            now: now(),
          });
          return delay != null ? ctx.setAlarm(delay) : Effect.void;
        };
        const reconcileAlarm = Effect.flatMap(sessionStore.loadPending(feed), reconcileAlarmWith);

        // Hydration: the work is durable (queued prompts and alarms on the feed, undelivered tool
        // results in KV) but the process alarm is not, and a rehydrated process is not handed its
        // pending input events again — so it must re-arm from that durable state here or sit idle
        // with work waiting. What was already pending is also what `onSpawn` decides the fate of.
        const startupPending = yield* sessionStore.loadPending(feed);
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
        const enqueueFollowUp = Effect.fnUntraced(function* (text: string) {
          const message = Message.make({
            sender: { role: 'user' },
            blocks: [ContentBlock.Text.make({ text, disposition: 'synthetic' })],
          });
          yield* sessionStore.enqueueMessage(feed, message);
          unseenWriteIds.add(message.id);
          yield* ctx.setAlarm(0);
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
          const handle = yield* Process.spawn(
            OperationProcess.make(hook.operation),
            { ...hook.input },
            {
              environment: { conversation: Obj.getURI(feed) },
              traceMeta: { conversation: Ref.make(feed) },
            },
          );
          if (untrackedExits.delete(handle.pid)) {
            return;
          }
          asyncHooks.push(handle.pid);
          asyncHookKeys = { ...asyncHookKeys, [handle.pid]: hook.key };
          yield* AsyncHooksCell.set(asyncHooks);
          yield* AsyncHookKeysCell.set(asyncHookKeys);
        }, Effect.provide(childServices));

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
            const handle = yield* Process.spawn(
              OperationProcess.make(hook.operation),
              { ...hook.input },
              {
                environment: { conversation: Obj.getURI(feed) },
                traceMeta: { conversation: Ref.make(feed) },
              },
            );
            return yield* Process.awaitOutput(handle).pipe(Effect.onInterrupt(() => handle.terminate()));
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
                  Effect.sync(() =>
                    log.warn('failed-request hook failed', { operation: hook.operation.meta.key, cause }),
                  ),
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
        const unseenWriteIds = new Set<string>();
        let unseenWriteWakes = 0;

        const pendingWork = (state: PendingState): boolean =>
          isAgentWorkPending({
            toolResults,
            pendingMessages: state.pendingMessages,
            pendingAlarms: state.pendingAlarms,
            delegations,
            toolCallManager,
          });

        // A turn that ends with an alarm pending leaves the process resident, and the reader is then
        // waiting on the wake rather than on the turn — so the last stage of that turn is no longer
        // what is happening.
        const reportSleeping = (state: PendingState): Effect.Effect<void, never, Trace.TraceService> =>
          state.pendingAlarms.length > 0 ? Trace.emitRequestPhase('sleeping') : Effect.void;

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
              const after = yield* sessionStore.loadPending(feed);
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
              for (const id of unseenWriteIds) {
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

            if (options.resident) {
              log('agent work complete, staying resident');
              return;
            }

            log('agent work complete, succeeding');
            ctx.succeed();
          });

        const maybeComplete = Effect.flatMap(sessionStore.loadPending(feed), maybeCompleteWith);

        // The reader's prompts queued since the running turn began, which it takes up at its next step boundary. A
        // follow-up this process queued for itself waits for the turn to end, as it asked to.
        // Each prompt taken is recorded in `taken`, the running turn's, so once the turn ends it is acked like the
        // turn's own prompt.
        const steer = (taken: string[]) =>
          Effect.gen(function* () {
            const queued = yield* sessionStore.loadQueued(feed);
            const prompts = queued.filter(
              (message) => isUserPrompt(message) && !selfQueued.has(message.id) && !ackedEntries.includes(message.id),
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
          log('begin request', { prompt });
          log('trace agent request begin');
          yield* Trace.write(Trace.AgentRequestBegin, {});
          const failedRequestHooks = yield* resolveRequestHooks;
          const mcpContext = yield* Effect.context<
            Database.Service | Registry.Service | Credential.CredentialsService
          >();
          markWork('agent.turn-begin');
          // Lanes give every queued prompt a turn of its own, and a tenant's turn answers only what was addressed to
          // it, so only the process's own turn on main takes up what the reader queued while it runs.
          const steerable = threading === undefined && thread === undefined && tenant === undefined;
          const steered: string[] = [];
          yield* (tenant?.producer ?? session)
            .runTurn({
              prompt,
              // The turn rewrites the queued message as its own, so the sender has to travel with it.
              sender: dequeued !== undefined && Obj.instanceOf(Message.Message, dequeued) ? dequeued.sender : undefined,
              // TODO(dmaretskyi): Polling currently broken, agent relies on completion notifications being delivered.
              // toolkit: AsynchronousExectionToolkit,
              system: options.systemPrompt,
              mcpServers: loadMcpServers({ feed, endpointOf: options.mcpEndpoint }).pipe(Effect.provide(mcpContext)),
              source:
                dequeued === undefined
                  ? undefined
                  : Obj.instanceOf(Message.Message, dequeued)
                    ? { message: dequeued.id }
                    : { alarm: dequeued.id },
              model: tenant?.model ?? model,
              thread,
              delegation,
              steer: steerable ? steer(steered) : undefined,
            })
            .pipe(
              withTurnStatus(chat),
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

        return {
          // Runs on a fresh spawn only — never on a resume, which is what a hibernated process gets.
          // So anything already pending here was left by a process that is gone for good: stopped by
          // the user, or dead without being rehydrated. Redelivering it would re-run a prompt the
          // reader stopped, and the next thing they type would queue behind it.
          onSpawn: Effect.fnUntraced(function* () {
            if (startupPending.pendingMessages.length > 0) {
              log.info('discarding queue entries left by a previous process', {
                count: startupPending.pendingMessages.length,
              });
              yield* Effect.forEach(startupPending.pendingMessages, (message) => sessionStore.ack(feed, message), {
                discard: true,
              });
            }
          }),
          // Control plane (§4.3): handlers run on the host process's server fiber, writing their
          // durable effect to the feed inline.
          rpcHandlers: yield* SessionControlRpcs.toHandlers({
            setAlarm: Effect.fn(function* ({ at, message }) {
              const alarm = yield* sessionStore.setAlarm(feed, {
                wakeAt: DateTime.toEpochMillis(at),
                message: message ?? undefined,
              });
              // Reconciling reads the feed back through the eventually-consistent index, so a wake
              // whose record has not landed yet arms nothing and nothing looks again.
              unseenAlarms.set(alarm.id, { wakeAt: alarm.wakeAt, wakes: 0 });
              yield* reconcileAlarm;
            }),
            enqueueMessage: Effect.fn(function* ({ content }) {
              const message = Message.make({ sender: { role: 'user' }, blocks: [...content] });
              yield* sessionStore.enqueueMessage(feed, message);
              selfQueued.add(message.id);
              unseenWriteIds.add(message.id);
              Queue.offerUnsafe(wake, undefined);
              yield* ctx.setAlarm(0);
            }),
          }),
          onInput: Effect.fnUntraced(function* (input: AgentInput) {
            log('agent onInput received', { backlog: toolResults.length });
            const message = makeInputMessage(input);
            // Recorded before the write, which yields: a completion check running meanwhile must see the prompt as owed.
            unseenWriteIds.add(message.id);
            yield* sessionStore.enqueueMessage(feed, message, inputThread(input));
            markWork('agent.prompt-queued');
            Queue.offerUnsafe(wake, undefined);
            yield* ctx.setAlarm(0);
            log('agent onInput enqueued to feed');
          }),
          onAlarm: Effect.fnUntraced(
            function* () {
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
                const state = yield* sessionStore.loadPending(feed);
                markWork('agent.pending-loaded');
                // An id still in the pending set has not caught up yet; one that has left it is
                // durably acked and no longer needs remembering.
                const stillPending = new Set([
                  ...state.pendingMessages.map((message) => message.id),
                  ...state.pendingAlarms.map((alarm) => alarm.id),
                ]);
                if (ackedEntries.some((id) => !stillPending.has(id))) {
                  ackedEntries = ackedEntries.filter((id) => stillPending.has(id));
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
                  // returns once the queue is drained and every lane has ended.
                  unseenWriteIds.clear();
                  unseenWriteWakes = 0;
                  if (selfWakes > 0) {
                    selfWakes = 0;
                    yield* SelfWakesCell.set(selfWakes);
                  }
                  yield* Trace.emitRequestPhase('preparing');
                  yield* runLanes(
                    {
                      pending: Effect.map(sessionStore.loadPending(feed), ({ pendingMessages }) =>
                        pendingMessages.filter((pending) => !ackedEntries.includes(pending.id)),
                      ),
                      run: (pending, thread) => {
                        // A subagent's task is never a person's prompt, so it runs on the process's own agent, and a
                        // subagent does not delegate in turn.
                        const subagent = thread !== undefined && subagentThreads.has(thread);
                        const tenant = subagent ? undefined : addressee(pending);
                        // A turn on main has no light thread yet runs beside the others, so the trace names its lane
                        // after the prompt it answers.
                        return executeTurn({
                          prompt: [...pending.blocks],
                          dequeued: pending,
                          thread,
                          tenant: tenant ? tenants.get(tenant.name) : undefined,
                          delegation: !subagent && tenant === undefined,
                        }).pipe(Effect.provideService(Trace.CurrentThread, thread ?? pending.id), Effect.orDie);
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
                          purpose: purposeOf(pending),
                          policy: threadPolicy,
                          ...(owner !== undefined ? { owner: { role: 'assistant', name: owner } } : {}),
                        });
                      },
                      merge: (thread) => TrajectoryStore.mergeThread(feed, thread, undefined, { policy: threadPolicy }),
                      forked: (pending) => TrajectoryStore.forkOf(feed, pending.id),
                      interrupted: (pending) => TrajectoryStore.interruptedThread(feed, pending.id),
                      delegated: (pending) =>
                        Effect.map(TrajectoryStore.delegatedThread(feed, pending.id), (thread) => {
                          if (thread !== undefined) {
                            subagentThreads.add(thread);
                          }
                          return thread;
                        }),
                      started: (pending) =>
                        Effect.map(TrajectoryStore.load(feed, Reducer.thread), ({ state }) =>
                          state.items.some((item) => item.id === pending.id && item.status === 'consumed'),
                        ),
                    },
                    { ...threading, wake },
                  );
                  const after = yield* sessionStore.loadPending(feed);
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
                    const after = yield* sessionStore.loadPending(feed);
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
                  yield* ctx.setAlarm(UNSEEN_WRITE_RETRY_MS);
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
              const after = yield* sessionStore.loadPending(feed);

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
                  feed,
                  enableBackgrounding: options.enableToolBackgrounding ?? false,
                }),
                AsynchronousExectionToolkitLayer,
                requestModelLayer,
              ).pipe(Layer.orDie),
            ),
          ),
          onChildEvent: Effect.fnUntraced(function* (event) {
            log('childEvent', { event });
            if (event._tag === 'exited' && asyncHooks.includes(event.pid)) {
              const key = asyncHookKeys[event.pid];
              asyncHooks = asyncHooks.filter((pid) => pid !== event.pid);
              const { [event.pid]: _exited, ...stillRunning } = asyncHookKeys;
              asyncHookKeys = stillRunning;
              yield* AsyncHooksCell.set(asyncHooks);
              yield* AsyncHookKeysCell.set(asyncHookKeys);
              const manager = yield* Process.ManagerService;
              const exit = yield* manager.attach(event.pid).pipe(Effect.flatMap(Process.awaitOutput), Effect.exit);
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
            if (event._tag === 'exited') {
              // A delegated sub-agent finished: read its result and hand it to the strategy (which
              // updates the work item and notifies the user). Unlike tool results, this does not
              // re-enter the turn — the supervisor folds it in out of band.
              const delegation = delegations.find((delegation) => delegation.pid === event.pid);
              if (delegation) {
                delegations = delegations.filter((other) => other.pid !== event.pid);
                yield* DelegationsCell.set(delegations);
                const manager = yield* Process.ManagerService;
                const child = yield* manager.attach(event.pid);
                const exit = yield* Process.awaitOutput(child).pipe(Effect.exit);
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
                const manager = yield* Process.ManagerService;
                const attachExit = yield* manager.attach(event.pid).pipe(Effect.exit);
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
                    : Process.awaitOutput(attachExit.value)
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
                yield* ctx.setAlarm(0);
                log('agent onChildEvent alarm scheduled', { depth: toolResults.length });
              } else {
                log.verbose('childEvent ignored non-tool call and not a delegation', { pid: event.pid });
                untrackedExits.add(event.pid);
              }
            }
          }),
        };
      }),
    ),
  );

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

  feed: Feed.Feed;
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

/** A prompt someone typed, as opposed to one the system wrote (a report, a tool result). */
/** A light thread's title: the start of its prompt's text. */
const purposeOf = (message: Message.Message): string | undefined => {
  const text = message.blocks
    .flatMap((block) => (block._tag === 'text' ? [block.text] : []))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length === 0 ? undefined : text.length > 80 ? `${text.slice(0, 79)}…` : text;
};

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

  constructor(storageService: StorageService.Service) {
    this.#storageService = storageService;
  }

  load() {
    return Effect.gen({ self: this }, function* () {
      this.#state = yield* ToolCallStateCell.get;
    }).pipe(Effect.provideService(StorageService.StorageService, this.#storageService));
  }

  beginCall(pid: Process.ID) {
    return Effect.gen({ self: this }, function* () {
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
      yield* ToolCallStateCell.set(this.#state);
    }).pipe(Effect.provideService(StorageService.StorageService, this.#storageService));
  }

  isToolCall(pid: Process.ID): boolean {
    return this.#state.activeCalls.some((call) => call.pid === pid);
  }

  isReported(pid: Process.ID) {
    return this.#state.activeCalls.some((call) => call.pid === pid && call.reported);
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
  feed,
}: ToolExecutionServiceOptions) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const childServices = yield* Effect.context<
        Process.ManagerService | OperationHandlerSet.OperationHandlerProvider
      >();
      return makeToolExecutionService({
        invoke: (tool, input) =>
          Effect.gen(function* () {
            const operationDef = getOperationFromTool(tool).pipe(Option.getOrThrow);
            log('invoking operation', { operationDef, input });
            const handle = yield* Process.spawn(OperationProcess.make(operationDef), input, {
              environment: {
                conversation: Obj.getURI(feed),
              },
              traceMeta: {
                conversation: Ref.make(feed),
              },
            });
            markWork('tool.spawned');
            yield* toolCallManager.beginCall(handle.pid);
            markWork('tool.call-recorded');
            log('invoked operation', { operationDef, input, pid: handle.pid });

            const awaitWithReport = Process.awaitOutput(handle).pipe(
              Effect.exit,
              Effect.tap(() => toolCallManager.markAsReported(handle.pid)),
            );
            const result = enableBackgrounding
              ? yield* awaitWithReport.pipe(
                  Effect.timeout(backgroundThreshold),
                  Effect.catchTag('TimeoutError', () =>
                    Effect.succeed(Exit.succeed(toolIsRunningInBackgroundResponse(handle.pid))),
                  ),
                )
              : yield* awaitWithReport;
            markWork('tool.settled');
            log('result', { result });
            return yield* result;
          }).pipe(Effect.provide(childServices)),
      });
    }),
  );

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
