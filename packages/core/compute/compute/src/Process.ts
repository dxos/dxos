//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as Option from 'effect/Option';
import type * as Atom from 'effect/reactivity/Atom';
import type * as Rpc from 'effect/rpc/Rpc';
import type * as RpcClient from 'effect/rpc/RpcClient';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import { Annotation, type Database } from '@dxos/echo';
import { BaseError } from '@dxos/errors';
import { SpaceId, URI } from '@dxos/keys';
import { Grant, Principal } from '@dxos/permission';
import type { SerializedError } from '@dxos/protocols';

import * as Operation from './Operation.ts';
import * as Trace from './Trace.ts';

export { RUN_AGAIN_ERROR_CODE, RUN_AGAIN_MESSAGE, RunAgainError } from './errors.ts';

//
// Process.
//

/** Opaque process id (arbitrary string). */
export const ID = Schema.String.pipe(Schema.brand('ProcessId'));
export type ID = Schema.Schema.Type<typeof ID>;

/**
 * Generic parameters for a all processes.
 */
export interface Params {
  /**
   * Process name for debugging purposes.
   */
  readonly name: string | null;

  /**
   * User-defined annotations for the process.
   * Can only be set when the process is spawned.
   */
  readonly annotations: Annotation.Dictionary;
}

/**
 * What the process is running on behalf of, fixed at spawn and inherited by child processes.
 *
 * Determines which services the runtime can provide (a space-scoped database, a conversation's harness).
 */
export interface Environment {
  /** Space the process is scoped to; absent for app-level work. */
  readonly space?: SpaceId;

  /** URI of the conversation feed (queue) the process is serving; absent outside a conversation. */
  readonly conversation?: URI.URI;
}

/**
 * The environment the running process was spawned with, for a handler that hands its work to another
 * runtime (e.g. EDGE dispatching an operation to its operation worker), which must carry the conversation along.
 */
export class EnvironmentService extends Context.Service<EnvironmentService, Environment>()(
  '@dxos/compute/Process.EnvironmentService',
) {}

/** The running process's environment; empty outside a process, so a handler can read it wherever it runs. */
export const currentEnvironment: Effect.Effect<Environment> = Effect.serviceOption(EnvironmentService).pipe(
  Effect.map(Option.getOrElse((): Environment => ({}))),
);

/**
 * Attaches the process to a target object.
 */
export const TargetAnnotation = Annotation.make({
  id: 'org.dxos.process.target',
  schema: URI.Schema,
});

/**
 * Notification descriptor for surfacing process lifecycle events to the user.
 */
export const NotifyAnnotation = Annotation.make({
  id: 'org.dxos.process.notify',
  schema: Operation.NotifyOptions,
});

/**
 * Marks a process as the harness host for its conversation (discovery substrate).
 *
 * @deprecated Find a session's process by {@link SessionAnnotation} instead.
 */
export const HarnessHostAnnotation = Annotation.make({
  id: 'org.dxos.process.harnessHost',
  schema: Schema.Boolean,
});

/**
 * The `Session` object (formerly `Chat`) the process works for, or the feed it runs on. A spawned child inherits it.
 */
export const SessionAnnotation = Annotation.make({
  id: 'org.dxos.process.session',
  schema: URI.Schema,
});

/**
 * The `Agent` object the process works for; absent for a standalone session. A spawned child inherits it.
 */
export const AgentAnnotation = Annotation.make({
  id: 'org.dxos.process.agent',
  schema: URI.Schema,
});

/**
 * The thread of its session the process works for (a tool call or code execution made from that thread); absent
 * for work on the session's main thread. A spawned child inherits it.
 */
export const ThreadAnnotation = Annotation.make({
  id: 'org.dxos.process.thread',
  schema: Schema.String,
});

/** The `Trigger` that fired the process; absent for work nothing triggered. A spawned child does not inherit it. */
export const TriggerAnnotation = Annotation.make({
  id: 'org.dxos.process.trigger',
  schema: URI.Schema,
});

/** Whether `info` is a conversation's agent process (stamped {@link HarnessHostAnnotation} at spawn). */
export const isHarnessHost = (info: Pick<Process, 'params'>): boolean =>
  Option.getOrElse(Annotation.getDictionary(info.params.annotations, HarnessHostAnnotation), () => false);

/**
 * Runtime state of a process.
 */
export enum State {
  // Command to spawn the process has been accepted locally but the runtime hosting it has not yet
  // acknowledged it. Only ever reported by a client queueing commands for a remote runtime
  // (`RemoteCommandQueue`); a process the local runtime owns is never in this state.
  STARTING = 'STARTING',

  // Process is actively running.
  RUNNING = 'RUNNING',

  // Process is waiting for a child process to complete or an alarm to trigger.
  HYBERNATING = 'HYBERNATING',

  // Process is waiting for input. It will only resume when input is submitted.
  IDLE = 'IDLE',

  // Process is terminating and will transition to TERMINATED state.
  // TODO(dmaretskyi): Consider removing.
  TERMINATING = 'TERMINATING',

  // Process has been externally terminated.
  TERMINATED = 'TERMINATED',

  // Process has completed successfully.
  SUCCEEDED = 'SUCCEEDED',

  // Process has failed.
  FAILED = 'FAILED',
}

/**
 * Whether a process in `state` has exited: SUCCEEDED, FAILED or TERMINATED. A runtime never moves a
 * process out of these states, which is what makes them final for a host.
 */
export const isExited = (state: State): boolean =>
  state === State.SUCCEEDED || state === State.FAILED || state === State.TERMINATED;

/**
 * Whether a process in `state` will never run another turn: {@link isExited}, or TERMINATING.
 * TERMINATING counts because the handle is already finished, so a caller adopting it would submit
 * input that is dropped and wait on a process that will never run again.
 */
export const isTerminal = (state: State): boolean => isExited(state) || state === State.TERMINATING;

/** Filters for {@link Manager.list}; an absent field matches everything. */
export interface Filter {
  readonly key?: string;
  /** Target object the process was spawned against ({@link TargetAnnotation}). */
  readonly target?: URI.URI;
  readonly state?: State;
  /** Space from the process's {@link Environment}; a process with no space matches no space filter. */
  readonly space?: SpaceId;
  readonly parentPid?: ID | null;
}

/**
 * Whether `info` satisfies `filter`. Exported so every {@link Manager} filters identically rather
 * than each implementation growing its own notion of a match.
 */
export const matchesFilter = (info: Data, filter: Filter = {}): boolean => {
  if (filter.key !== undefined && info.key !== filter.key) {
    return false;
  }
  if (filter.state !== undefined && info.state !== filter.state) {
    return false;
  }
  if (filter.space !== undefined && info.environment.space !== filter.space) {
    return false;
  }
  if (filter.parentPid !== undefined && info.parentPid !== filter.parentPid) {
    return false;
  }
  if (
    filter.target !== undefined &&
    Option.getOrUndefined(Annotation.getDictionary(info.params.annotations, TargetAnnotation)) !== filter.target
  ) {
    return false;
  }
  return true;
};

/** {@link Manager.list} over a tree read, so a manager implements it by supplying only that read. */
export const listFromTree =
  (processTree: Effect.Effect<readonly Process[]>) =>
  (filter?: Filter): Effect.Effect<readonly Process[]> =>
    Effect.map(processTree, (tree) => tree.filter((info) => matchesFilter(info, filter)));

export interface SubscribeEphemeralOptions {
  /**
   * Replay the buffered events before streaming new ones (the default), so a reader attaching mid-turn
   * sees the turn so far. A reader that subscribes BEFORE causing the work it wants to follow passes
   * `false`: the buffer then holds only earlier turns, which would read as the new one.
   */
  readonly replay?: boolean;
}

/**
 * The plain fields of a {@link Process}: what a process tree holds, what crosses the wire, and what
 * {@link make} turns back into a process.
 */
export interface Data {
  readonly pid: ID;
  readonly parentPid: ID | null;

  /**
   * Key of the process.
   *
   * NOTE: There might be multiple running processes with the same key.
   */
  readonly key: string;

  /**
   * Parameters of the process.
   */
  readonly params: Params;

  /**
   * What the process is running on behalf of. See {@link Environment}.
   */
  readonly environment: Environment;

  /**
   * State of the process.
   */
  readonly state: State;

  /**
   * How the process failed as a serializable {@link SerializedError} (its `context` carries any
   * structured detail, e.g. a notify override), or `null` unless it is in FAILED state.
   */
  readonly error: SerializedError | null;

  /**
   * UNIX timestamp in milliseconds.
   */
  readonly startedAt: number;

  /**
   * UNIX timestamp in milliseconds.
   */
  readonly completedAt: Option.Option<number>;

  /**
   * Every authority the process is held to, those it inherited first and its own last; each must admit a call that
   * declares requirements. Absent when it holds none.
   *
   * @experimental
   */
  readonly authorities?: readonly Authority[];

  readonly metrics: {
    /**
     * Total wall time of all handler invocations of the process in milliseconds.
     */
    readonly wallTime: number;

    /**
     * Total number of inputs submitted to the process.
     */
    readonly inputCount: number;

    /**
     * Total number of outputs submitted to the process.
     */
    readonly outputCount: number;
  };
}

export interface Status {
  readonly state: State;
  readonly exit: Option.Option<Exit.Exit<void>>;

  readonly startedAt: Date;
  readonly completedAt: Option.Option<Date>;
}

/**
 * A process: one running (or finished) instance of a durable operation, wherever its runtime runs.
 *
 * Its {@link Data} fields are plain values; the rest are live members that talk to the runtime.
 * A process read from a tree or list is a cheap snapshot that reaches its runtime only once a
 * live member is used (see {@link make}).
 */
/** Options for {@link Process.runUntilSettled}. */
export interface RunUntilSettledOptions {
  /**
   * Also wait through an alarm set for a later time, not only one that is due now. Defaults to `true`.
   * The wait can be very long (up to the longest timer the process sets), which is why drains turn it off.
   */
  readonly waitForFutureAlarms?: boolean;
}

export interface Process<_Input = any, _Output = any, _Rpcs extends Rpc.Any = any> extends Data {
  submitInput(input: _Input): Effect.Effect<void>;
  subscribeOutputs(): Stream.Stream<_Output>;

  /**
   * Subscribe to ephemeral trace messages for this process.
   * Replays buffered events, then streams new ones as they arrive.
   * The stream completes when the process reaches a terminal state, and not before it has delivered
   * every message the process wrote while the subscription was open: a reader that runs it to its
   * end has the whole of what the process said, however the messages travelled.
   *
   * When consuming this stream from a short-lived parent effect (e.g. React
   * `useEffect` that `runPromise(Effect.forEach(subscribe))` and returns), fork
   * the collector with {@link Effect.forkDetach}, not {@link Effect.forkChild} — the
   * parent scope closes as soon as `forEach` finishes and interrupts scoped forks
   * before live `pushEphemeral` events arrive. Interrupt the daemon fiber explicitly
   * on dispose.
   */
  subscribeEphemeral(options?: SubscribeEphemeralOptions): Stream.Stream<Trace.Message>;

  terminate(): Effect.Effect<void>;
  readonly status: Status;

  /**
   * Absolute due-time (epoch ms) of the process's pending alarm, or `null` when none is scheduled.
   * A host that suspends the process between turns (a Durable Object) mirrors this onto its own
   * scheduler, since the runtime's alarm is an in-memory timer.
   */
  readonly alarmDueAt: number | null;
  statusAtom: Atom.Atom<Status>;

  /**
   * Resolves when the process reaches {@link State.IDLE} (nothing in-flight; waiting for input),
   * or a terminal state ({@link State.SUCCEEDED}, {@link State.TERMINATED}, {@link State.FAILED}).
   *
   * Does not resolve while the process is {@link State.HYBERNATING} (e.g. alarm pending or non-terminal child).
   * The effect keeps waiting until that external work finishes and the process becomes idle or terminal.
   *
   * If the process fails, this effect throws a defect.
   */
  runToCompletion(): Effect.Effect<void>;

  /**
   * Resolves when the process settles its current foreground turn: {@link State.IDLE} or
   * {@link State.SUCCEEDED}, or {@link State.HYBERNATING} with no pending alarm
   * (i.e. only background children remain in flight).
   *
   * Unlike {@link runToCompletion}, this does NOT wait for background children (e.g. delegated
   * sub-agents) to finish — so a supervisor's chat turn returns as soon as its reply is complete,
   * while sub-agents continue running and report back out of band. Still waits through
   * alarm-pending hybernation (more queued turn work) unless the alarm lies in the future and
   * {@link RunUntilSettledOptions.waitForFutureAlarms} is off. Defects on {@link State.FAILED}.
   */
  runUntilSettled(options?: RunUntilSettledOptions): Effect.Effect<void>;

  /**
   * Submits each input in order, then streams outputs until the process reaches {@link State.IDLE}
   * or {@link State.SUCCEEDED}. While {@link State.HYBERNATING}, keeps waiting for outputs
   * or a terminal state. The stream fails with a defect if the process reaches {@link State.FAILED}
   * or {@link State.TERMINATED}.
   */
  runAndExit(options: { readonly inputs: readonly _Input[] }): Stream.Stream<_Output>;

  /**
   * Hydrates a dormant persisted process using the supplied definition.
   * No-op when the handle is already live (returns self).
   */
  hydrate(definition: Operation.Durable<_Input, _Output, any, any>): Effect.Effect<Process<_Input, _Output, _Rpcs>>;

  readonly rpc: RpcClient.RpcClient<_Rpcs>;
}

// `any` Rpcs keeps every process assignable regardless of its concrete RPC group (variance, see design spec §4.4).
export type Any = Process<any, any, any>;

/**
 * Who a process acts as and the grants it holds. Data: it is persisted with the process, so a rehydrated process keeps
 * its limits, and it can be sent with a remote spawn.
 *
 * @experimental
 */
export const Authority = Schema.Struct({
  /** The principal the process acts as: the audience its grants name. */
  principal: Principal.Principal,
  /** The grants the process holds for that principal. */
  grants: Schema.Array(Grant.Grant),
  /**
   * Operations of these mutation classes are refused whatever the grants, to the process and to those it spawns. An
   * operation that states no class is not refused.
   */
  withhold: Schema.optional(Schema.Array(Operation.MutationAnnotation.schema)),
}).pipe(Schema.annotate({ title: 'Authority' }));
export type Authority = Schema.Schema.Type<typeof Authority>;

/**
 * Options for spawning a process.
 */
export interface SpawnOptions {
  /**
   * Parent process ID — child inherits the parent's trace context.
   * Inside a process, its {@link ManagerService} defaults this to that process; pass `undefined`
   * explicitly to spawn a detached process.
   */
  readonly parentProcessId?: ID;

  /**
   * Process name for debugging purposes.
   */
  readonly name?: string;

  /**
   * Target object that this process is assigned to.
   * Ergonomic shorthand folded into {@link TargetAnnotation} on the process annotations.
   */
  // TODO(dmaretskyi): Consider opaques metadata instead of opinionated `target` field.
  readonly target?: URI.URI;

  /**
   * Tracing metadata for this invocation.
   */
  readonly traceMeta?: Trace.Meta;

  readonly environment?: Environment;

  /**
   * Who the process acts as and the grants it holds. Every call the process makes that declares requirements must be
   * admitted by this authority and by each ancestor's (and, for a detached spawn, the spawner's), so a child never
   * widens what it inherits. A process that holds none is refused every such call. Persisted with the process; grants
   * are added later through the host manager's `grant`, or by consent.
   *
   * @experimental
   */
  readonly authority?: Authority;

  /**
   * Who the process's database writes are attributed to (see `Database.Origin`); also the origin of every process it
   * invokes. Persisted with the process, so a restored process keeps it.
   */
  readonly origin?: Database.Origin;

  /**
   * User-facing notifications requested for this process's lifecycle phases.
   * Ergonomic shorthand folded into {@link NotifyAnnotation} on the process annotations.
   */
  readonly notify?: Operation.NotifyOptions;

  /**
   * User-defined annotations to attach to the process.
   * Caller-supplied entries are merged over the {@link target}/{@link notify} shorthands.
   */
  readonly annotations?: Annotation.Dictionary;
}

export interface ListOptions {
  /**
   * Filter processes by process definition key.
   */
  readonly key?: string;

  /**
   * Filter processes by parent process ID.
   */
  readonly parentProcessId?: ID;

  /**
   * Filter processes by state.
   */
  readonly state?: State;

  /**
   * Filter processes by target object ID.
   */
  readonly target?: URI.URI;
}

//
// Manager.
//

/** Where a process runs: this runtime, or the remote (EDGE) runtime hosting `space`. */
export type Location = { readonly kind: 'local' } | { readonly kind: 'edge'; readonly space: SpaceId };

/**
 * Where a process another runtime hosts runs, stamped by the manager that lists it into this client's tree; absent
 * on this runtime's own processes.
 */
export const LocationAnnotation = Annotation.make({
  id: 'org.dxos.process.location',
  schema: Schema.Union([
    Schema.Struct({ kind: Schema.Literal('local') }),
    Schema.Struct({ kind: Schema.Literal('edge'), space: SpaceId }),
  ]),
});

export interface LocationOptions {
  /** Defaults to local. */
  readonly location?: Location;
}

/**
 * Every process this client can see or run, local and remote, behind one surface.
 *
 * The reads span both runtimes, so they answer "is my process running, wherever it runs" — which is
 * what a UI renders and what a caller holding no handle can ask. The control verbs take a
 * {@link Location}: a remote process is not a local one, so the caller still names where it runs,
 * but no longer has to hold both managers to do so.
 */
export interface Manager {
  /**
   * The process the caller runs in, read from {@link CurrentProcess}. Fails outside a process.
   */
  readonly current: Effect.Effect<Process, NoCurrentProcessError>;

  /** Current state of the process tree. */
  readonly processTree: Effect.Effect<readonly Process[]>;

  /** Atom for the process tree. */
  readonly processTreeAtom: Atom.Atom<readonly Process[]>;

  /**
   * The process tree narrowed by {@link Filter}. A filter naming a space re-reads that space from
   * the remote runtime first, so it is the authoritative read where the atom is the cheap one.
   */
  list(filter?: Filter): Effect.Effect<readonly Process[]>;

  /**
   * Stream ephemeral trace messages matching `filter` (DX-1125), sourced from local in-process
   * runtimes and remote runtimes broadcasting over the space swarm. Used to drive live progress UI.
   */
  subscribeToTraceMessages(filter: Trace.Filter): Stream.Stream<Trace.Message>;

  /**
   * Spawn a process at `options.location`. A remote host is sent only the definition's key; the
   * definition stays local, supplying the codecs and RPC group the handle is typed by.
   *
   * A script operation spawns like a durable one: the runtime runs its code itself, so the run is a
   * process like any other — a pid, a parent, its authority, children of its own.
   *
   * Dies when the location is a remote runtime that offers no process control.
   */
  spawn<I, O, Rpcs extends Rpc.Any = never>(
    definition: Operation.Durable<I, O, any, Rpcs> | Operation.ScriptDefinition<I, O>,
    options?: SpawnOptions & LocationOptions,
  ): Effect.Effect<Process<I, O, Rpcs>>;

  /**
   * Live processes at `options.location` matching `options`. Dormant entries require
   * {@link Process.hydrate} before inputs can be submitted.
   *
   * Dies when the location is a remote runtime that offers no process control.
   */
  handles(options?: ListOptions & LocationOptions): Effect.Effect<readonly Any[]>;

  /**
   * The live process `pid` at `options.location`. A process that has already exited
   * replays its outputs, so its result stays readable after the exit.
   *
   * Dies when no such process is known, or when the location is a remote runtime that offers no
   * process control.
   */
  attach<I, O, Rpcs extends Rpc.Any = never>(pid: ID, options?: LocationOptions): Effect.Effect<Process<I, O, Rpcs>>;

  /**
   * Adds grants to a process's own authority (see {@link SpawnOptions.authority}), persisted with it. Its ancestors'
   * authorities still apply, so a grant never lets a child exceed its parent. Dies when the process is not live, was
   * spawned without an authority of its own, or runs on a remote runtime.
   *
   * The manager a process sees grants only to processes held to that process's authorities, never to itself or an
   * ancestor, so no process can widen past what it holds.
   *
   * TODO(dmaretskyi): Not yet secure as a grant path: the host's manager adds any grant to any process, and the issuer of
   *  a grant is not checked to hold what it grants. Limit it later, e.g. by verifying the issuer, or by moving grants
   *  into a store keyed by principal.
   *
   * @experimental
   */
  grant(pid: ID, grants: readonly Grant.Grant[]): Effect.Effect<void>;
}

/**
 * The first output of a single-output process (e.g. one running an operation), failing with the
 * process's own cause when it fails without one.
 */
export const awaitOutput = <O>(handle: Process<any, O, any>): Effect.Effect<O> =>
  handle.subscribeOutputs().pipe(
    Stream.runHead,
    Effect.flatMap(
      Option.match({
        onSome: Effect.succeed,
        onNone: () => {
          switch (handle.status.state) {
            case State.FAILED:
              return Effect.failCause(
                handle.status.exit.pipe(
                  Option.flatMap(Exit.getCause),
                  Option.getOrElse(() => Cause.die('Operation failed with unknown error')),
                ),
              );
            case State.TERMINATED:
              return Effect.die('Operation was terminated');
            case State.SUCCEEDED:
              return Effect.die('Process produced no output');
            default:
              // Outputs close on a live process only when its manager suspends it (app shutdown): the
              // wait was cut short rather than answered.
              return Effect.interrupt;
          }
        },
      }),
    ),
  );

/** What {@link awaitOutputWithEvents} answers with. */
export interface OutputWithEvents<O> {
  /** The process's output, or the cause it failed with: {@link awaitOutput}, not failing the caller. */
  readonly output: Exit.Exit<O>;
  /** The events of the requested types the process wrote from `work` on, in the order it wrote them. */
  readonly events: readonly Trace.FlatEvent[];
}

/**
 * Runs `work` on a single-output process and waits for it to exit, answering with its output and
 * the ephemeral events of `eventTypes` it wrote meanwhile (e.g. what a script printed).
 *
 * The subscription is taken before `work` and skips the replay, so the events are this work's and
 * none of an earlier turn's; it is read to its end, which {@link Process.subscribeEphemeral} reaches
 * only after delivering everything the process wrote.
 */
export const awaitOutputWithEvents = Effect.fnUntraced(function* <O, R>(
  handle: Process<any, O, any>,
  options: {
    /** What makes the process produce its output, e.g. `handle.submitInput(input)`. */
    readonly work: Effect.Effect<void, never, R>;
    readonly eventTypes: readonly Trace.EventType<any>[];
  },
): Effect.fn.Return<OutputWithEvents<O>, never, R> {
  const keys = new Set(options.eventTypes.map((eventType) => eventType.key));
  // Started inline: a fork that is only scheduled would subscribe after `work` wrote its first event.
  const collector = yield* handle
    .subscribeEphemeral({ replay: false })
    .pipe(Stream.runCollect, Effect.forkChild({ startImmediately: true }));
  yield* options.work;
  const output = yield* Effect.exit(awaitOutput(handle));
  const messages = yield* Fiber.join(collector);
  const events = [...messages].flatMap((message) => Trace.flatten(message).filter((event) => keys.has(event.type)));
  // A remote handle delivers what its live source dropped only once the process has exited, after
  // the events written later; the sort is stable, so events delivered in order stay in it.
  return { output, events: events.sort((left, right) => left.timestamp - right.timestamp) };
});

export class ManagerService extends Context.Service<ManagerService, Manager>()(
  '@dxos/compute/Process.ManagerService',
) {}

/** Raised by {@link current} outside a process. */
export class NoCurrentProcessError extends BaseError.extend('NoCurrentProcessError', 'Not running inside a process') {}

/**
 * The process the calling fiber runs in; none outside a process. Each process handle sets it on the context its
 * handlers run with, so code finds its process without asking its caller for a process-scoped service.
 */
export const CurrentProcess: Context.Reference<Option.Option<Process>> = Context.Reference<Option.Option<Process>>(
  '@dxos/compute/Process/CurrentProcess',
  { defaultValue: () => Option.none() },
);

/**
 * The process the calling code runs in, read from {@link CurrentProcess}.
 */
export const current: Effect.Effect<Process, NoCurrentProcessError> = Effect.flatMap(CurrentProcess, (process) =>
  Option.match(process, {
    onNone: () => Effect.fail(new NoCurrentProcessError()),
    onSome: Effect.succeed,
  }),
);

/**
 * Spawns `definition` — a durable operation or a script operation — through the ambient
 * {@link ManagerService} and submits `input`; read its result with {@link awaitOutput}.
 */
export const spawn = <I, O, Rpcs extends Rpc.Any = never>(
  definition: Operation.Durable<I, O, any, Rpcs> | Operation.ScriptDefinition<I, O>,
  input: I,
  options?: SpawnOptions & LocationOptions,
): Effect.Effect<Process<I, O, Rpcs>, never, ManagerService> =>
  Effect.gen(function* () {
    const manager = yield* ManagerService;
    const name = Operation.isScript(definition) ? definition.meta.name : definition.name;
    const handle = yield* manager.spawn(definition, {
      ...(name !== undefined ? { name } : {}),
      ...options,
    });
    yield* handle.submitInput(input);
    return handle;
  });

/**
 * New process is spawned.
 */
export const SpawnedEvent = Trace.EventType('process.spawned', {
  schema: Schema.Void,
  isEphemeral: false,
});

/**
 * Process has reached a terminal state.
 */
export const ExitedEvent = Trace.EventType('process.exited', {
  schema: Schema.Struct({
    outcome: Schema.Literals(['succeeded', 'failed', 'terminated']),
  }),
  isEphemeral: false,
});

/**
 * Renders spawned processes as a forest: top-level rows use "- ", nested rows use ├── / └── / │.
 */
export const prettyProcessTree = (tree: readonly Process[]): string => {
  if (tree.length === 0) {
    return '';
  }

  const pidSet = new Set(tree.map((node) => node.pid));
  const childrenByParent = new Map<string, Process[]>();
  const roots: Process[] = [];

  for (const node of tree) {
    const parent = node.parentPid;
    if (parent === null || !pidSet.has(parent)) {
      roots.push(node);
      continue;
    }
    const key = String(parent);
    const siblings = childrenByParent.get(key) ?? [];
    siblings.push(node);
    childrenByParent.set(key, siblings);
  }

  const byPid = (a: Process, b: Process) => String(a.pid).localeCompare(String(b.pid));
  roots.sort(byPid);
  for (const siblings of childrenByParent.values()) {
    siblings.sort(byPid);
  }

  const formatLabel = (node: Process): string => {
    const idShort = String(node.pid).slice(0, 6);
    const parts = [idShort, node.state];
    if (node.params.name != null && node.params.name !== '') {
      parts.push(node.params.name);
    }
    if (node.error != null) {
      parts.push(`(${node.error.message ?? node.error.name ?? 'error'})`);
    }
    const { inputCount, outputCount, wallTime } = node.metrics;
    parts.push(`[in:${inputCount} out:${outputCount} wall:${Math.round(wallTime)}ms]`);
    return parts.join(' ');
  };

  const lines: string[] = [];

  const walk = (node: Process, prefix: string, isLast: boolean, isRoot: boolean): void => {
    if (isRoot) {
      lines.push(`- ${formatLabel(node)}`);
    } else {
      const branch = isLast ? '└── ' : '├── ';
      lines.push(`${prefix}${branch}${formatLabel(node)}`);
    }

    const children = childrenByParent.get(String(node.pid)) ?? [];
    const nextPrefix = isRoot ? '  ' : `${prefix}${isLast ? '    ' : '│   '}`;
    children.forEach((child, index) => {
      walk(child, nextPrefix, index === children.length - 1, false);
    });
  };

  for (const root of roots) {
    walk(root, '', true, true);
  }

  return lines.join('\n');
};
