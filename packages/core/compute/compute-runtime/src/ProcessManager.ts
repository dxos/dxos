//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as Queue from 'effect/Queue';
import * as Atom from 'effect/reactivity/Atom';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Rpc from 'effect/rpc/Rpc';
import * as RpcClient from 'effect/rpc/RpcClient';
import * as RpcGroup from 'effect/rpc/RpcGroup';
import * as RpcTest from 'effect/rpc/RpcTest';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';
import * as Semaphore from 'effect/Semaphore';
import * as Stream from 'effect/Stream';
import type * as Tracer from 'effect/Tracer';

import * as Budget from '@dxos/compute/Budget';
import * as Cancellation from '@dxos/compute/Cancellation';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as StorageService from '@dxos/compute/StorageService';
import * as Trace from '@dxos/compute/Trace';
import { Annotation, Database, DXN } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as SpanAttributes from '@dxos/effect/SpanAttributes';
import type { SpaceId, URI } from '@dxos/keys';
import { log } from '@dxos/log';
import { type Grant } from '@dxos/permission';
import { markWork } from '@dxos/util';

import * as Consent from './Consent.ts';
import { isInMemory, markInMemory } from './in-memory-process.ts';
import { type ProcessIdGenerator, UUIDProcessIdGenerator } from './process-id.ts';
import { ProcessManagerService } from './process-manager-service.ts';
import { type PersistedProcess, ProcessStore } from './process-store.ts';
import { createProcessTraceService } from './process-trace.ts';
import * as ProcessHandle from './ProcessHandle.ts';
import * as ProcessOperationInvoker from './ProcessOperationInvoker.ts';
import * as ScriptRunner from './ScriptRunner.ts';
import { layer as storageServiceLayer } from './storage-service-layer.ts';
import * as Verifier from './Verifier.ts';

/** The optional services that resolve; one the runtime cannot provide is left out rather than failing the process. */
const resolveOptional = (
  tags: readonly Context.Key<any, unknown>[],
  context: ServiceBroker.ResolutionContext,
): Effect.Effect<Context.Context<never>, never, Scope.Scope | ServiceBroker.ServiceBroker> =>
  Effect.map(
    Effect.forEach(tags, (tag) =>
      ServiceBroker.resolveAll([tag], context).pipe(Effect.orElseSucceed(() => Context.empty())),
    ),
    (contexts): Context.Context<never> => Context.mergeAll(Context.empty(), ...contexts),
  );

/**
 * The origin a process's database writes are attributed to. A process serving a conversation is an agent's work,
 * not a person's, and its children inherit the conversation; any other process takes the origin it was spawned with.
 */
const resolveOrigin = (
  environment: Process.Environment,
  requested: Database.Origin | undefined,
): Database.Origin | undefined => (environment.conversation != null ? 'system' : requested);

const originContext = (origin: Database.Origin | undefined): Context.Context<never> =>
  origin !== undefined ? Context.make(Database.Origin, origin) : Context.empty();

export {
  type ProcessIdGenerator,
  SequentialProcessIdGenerator as SequentialIdGenerator,
  SequentialProcessIdGenerator,
  UUIDProcessIdGenerator,
} from './process-id.ts';

/**
 * Builds the in-memory loopback RPC client for a process's declared control surface.
 * The control plane is untyped at runtime (`RpcGroup`/`RpcClient` carry `any`; see design spec §4.4),
 * so `definition.rpcs` and `rpcHandlers` introduce `any` into `makeClient`'s requirement set. Providing
 * the handler context and scope here discharges them, pinning the residual to `never` for callers.
 */
const makeLoopbackRpcClient = (
  rpcs: RpcGroup.RpcGroup<any>,
  rpcHandlers: Context.Context<any>,
  scope: Scope.Scope,
): Effect.Effect<RpcClient.RpcClient<any>> =>
  RpcTest.makeClient(rpcs).pipe(Effect.provide(rpcHandlers), Effect.provideService(Scope.Scope, scope));

/**
 * What `spawn` runs: a durable definition as given, or the handler this runtime builds for a script
 * operation — which carries code rather than a handler, so the runtime runs it through its script
 * backend. Keyed by the operation, so the run sits in the tree under the key a reader already knows
 * and an EDGE runtime resolves the same operation by.
 */
const processDefinition = <I, O, Rpcs extends Rpc.Any>(
  definition: Operation.Durable<I, O, any, Rpcs> | Operation.ScriptDefinition<I, O>,
): Operation.Durable<I, O, any, Rpcs> => (Operation.isScript(definition) ? scriptHandler(definition) : definition);

const scriptHandler = <I, O>(
  op: Operation.ScriptDefinition<I, O>,
): Operation.Durable<I, O, ScriptRunner.Requirements> =>
  Operation.makeDurable({
    key: DXN.getName(op.meta.key),
    name: op.meta.name ?? String(op.meta.key),
    // The operation's own codecs, so the process is typed as the operation a caller invoked.
    input: op.input,
    output: op.output,
    // What the script runs against: its calls, its children and what it prints are its own
    // process's, which is what `ScriptRunner.Requirements` names.
    services: [Operation.Service, Process.ManagerService, ServiceBroker.ServiceBroker, Trace.TraceService],
    // Optional so a caller that hands its scripts a backend (`ScriptRunner.Override`) runs them on a
    // runtime that installs none.
    optionalServices: [ScriptRunner.Service],
  }).pipe(
    Operation.withDurableHandler((ctx) =>
      Effect.gen(function* () {
        const installed = yield* Effect.serviceOption(ScriptRunner.Service);
        const runner = Option.orElse(yield* ScriptRunner.Override, () => installed);
        return {
          onInput: Effect.fnUntraced(
            function* (input: I) {
              yield* Trace.write(Trace.OperationStart, {
                key: String(op.meta.key),
                name: op.meta.name,
                icon: op.meta.icon,
              });
              // Here rather than where a script is invoked, since one can be spawned directly.
              yield* Verifier.refuseRestricted(`Script operation "${op.meta.key}"`);
              if (Option.isNone(runner)) {
                return yield* Effect.fail(
                  new Operation.ScriptError({
                    message: `Script operation '${op.meta.key}' cannot run: this runtime has no script backend.`,
                  }),
                );
              }
              // The script's own process, so what its code invokes, spawns and prints belongs to this
              // process rather than to whoever asked for the script.
              const context = yield* Effect.context<ScriptRunner.Requirements>();
              const value = yield* runner.value.run(ScriptRunner.request(op, input), { context });
              // Decoded against the operation's declared output: a script that answers with another
              // value is told so here rather than its caller reading a mistyped one.
              const output = yield* Schema.decodeUnknownEffect(Schema.toType(op.output))(value).pipe(
                Effect.mapError(
                  (error) =>
                    new Operation.ScriptFailure({
                      message: `Script operation '${op.meta.key}' declares an output its run did not produce: ${String(error)}`,
                    }),
                ),
              );
              ctx.submitOutput(output);
              ctx.succeed();
              yield* Trace.write(Trace.OperationEnd, {
                key: String(op.meta.key),
                name: op.meta.name,
                icon: op.meta.icon,
                outcome: 'success',
              });
            },
            // A script that failed and one that could not be run both fail the process, as a
            // handler's failure does: the caller reads the cause, and a trigger retries the run.
            Effect.orDie,
            Effect.catchDefect((defect) =>
              Trace.write(Trace.OperationEnd, {
                key: String(op.meta.key),
                name: op.meta.name,
                icon: op.meta.icon,
                outcome: 'failure',
                error: defect instanceof Error ? defect.message : String(defect),
                ...(defect instanceof Error ? { errorCode: defect.name } : {}),
              }).pipe(Effect.andThen(Effect.die(defect))),
            ),
          ),
        };
      }),
    ),
    // A script interrupted mid-run cannot be resumed: its evaluation state belonged to the runtime that ran it.
    markInMemory,
  );

const FINISHED_PROCESS_RETENTION = 200;

/**
 * Shared no-op RPC client for handles that expose no live RPC surface (e.g. dormant persisted handles).
 * Built from an empty group, so it serves no requests; the dedicated scope is never closed. The client
 * is widened to the untyped `RpcClient<any>` surface stored on handles (`RpcClient` is invariant in its
 * group, so a `RpcClient<never>` is not otherwise assignable; see design spec §4.4).
 */
const EMPTY_RPC_CLIENT: RpcClient.RpcClient<any> = Effect.runSync(
  // `RpcGroup`/`RpcClient` are invariant in their group; the empty group is widened to the untyped
  // `any` surface so the resulting client matches `Process.Process.rpc` (see design spec §4.4).
  makeLoopbackRpcClient(
    RpcGroup.make() as unknown as RpcGroup.RpcGroup<any>,
    Context.empty() as Context.Context<any>,
    Effect.runSync(Scope.make()),
  ),
);

const matchesListOptions = (
  fields: {
    readonly key: string;
    readonly parentId: Process.ID | null;
    readonly state: Process.State;
    readonly annotations: Annotation.Dictionary;
  },
  options?: Process.ListOptions,
): boolean => {
  if (options?.key !== undefined && fields.key !== options.key) {
    return false;
  }
  if (options?.parentProcessId !== undefined && fields.parentId !== options.parentProcessId) {
    return false;
  }
  if (options?.state !== undefined && fields.state !== options.state) {
    return false;
  }
  if (options?.target !== undefined) {
    const target = Annotation.getDictionary(fields.annotations, Process.TargetAnnotation);
    if (Option.getOrUndefined(target) !== options.target) {
      return false;
    }
  }
  return true;
};

/**
 * API for managing processes.
 */
export interface Manager {
  /**
   * Spawn a new process from a process definition: a durable operation, or a script operation, whose
   * code this runtime runs through its script backend ({@link ScriptRunner.Service}).
   */
  spawn<I, O, Rpcs extends Rpc.Any = never>(
    definition: Operation.Durable<I, O, any, Rpcs> | Operation.ScriptDefinition<I, O>,
    options?: Process.SpawnOptions,
  ): Effect.Effect<Process.Process<I, O, Rpcs>>;

  /**
   * Adds grants to a process's own authority (see `Process.SpawnOptions.authority`), persisted with it, and to every
   * copy of that authority its children inherited. The `Process.Manager` a process sees grants only to processes held
   * to its own authorities, never to itself, so no process can widen past what it holds. Its ancestors' authorities
   * still apply. Dies when the process is not live or was spawned without an authority of its own.
   */
  grant(pid: Process.ID, grants: readonly Grant.Grant[]): Effect.Effect<void>;

  /**
   * Attach to an existing process.
   */
  attach<I, O, Rpcs extends Rpc.Any = never>(id: Process.ID): Effect.Effect<Process.Process<I, O, Rpcs>>;

  /**
   * Lists live processes and, when no live match exists, non-terminal processes
   * persisted in durable storage. Dormant entries expose {@link Process.Process.pid} and
   * metadata but require {@link Process.Process.hydrate} before inputs can be submitted.
   */
  list(options?: Process.ListOptions): Effect.Effect<readonly Process.Any[]>;

  runAllProcessesToCompletion(): Effect.Effect<void>;

  /**
   * Suspends all live processes, clears in-memory handle state, and persists durable records to KV.
   * Mimics app teardown. Idempotent — safe to call multiple times before {@link startup}.
   * Live processes must be rehydrated externally via {@link Process.Process.hydrate} after {@link startup}.
   */
  shutdown(): Effect.Effect<void>;

  /**
   * Marks the manager as ready after {@link shutdown}, mimicking a fresh boot from KV storage.
   * Does not rehydrate processes — callers supply definitions via {@link Process.Process.hydrate}.
   */
  startup(): Effect.Effect<void>;

  /**
   * Operation handlers supplied at construction (same set used for nested {@link Operation.Service} in processes).
   */
  readonly operationHandlerSet: OperationHandlerSet.OperationHandlerSet;

  /**
   * Local (this-runtime) process tree. The aggregate {@link Process.ManagerService} is assembled from
   * this plus the remote tree by {@link UnifiedProcessManager.layer}.
   */
  readonly processTreeAtom: Atom.Atom<readonly Process.Process[]>;

  /** Ephemeral trace messages from this runtime's processes matching `filter` (DX-1125). */
  subscribeToTraceMessages(filter: Trace.Filter): Stream.Stream<Trace.Message>;
}

export { ProcessManagerService };
export { ProcessManagerService as Service };

export interface ImplOpts {
  registry: Registry.AtomRegistry;
  /** Checks a process's calls against the authorities it is held to. */
  verifier: Verifier.Api;
  kvStore: KeyValueStore.KeyValueStore;
  traceSink: Trace.Sink;
  serviceBroker?: ServiceBroker.ServiceBroker;
  handlerSet?: OperationHandlerSet.OperationHandlerSet;
  idGenerator?: ProcessIdGenerator;

  /**
   * Runtime name to stamp on trace messages emitted by processes spawned by this manager.
   * Identifies which runtime (local app, edge intrinsic, edge worker, ...) executed the code.
   * Per-spawn `Process.SpawnOptions.traceMeta.runtimeName` takes precedence over this default.
   */
  runtimeName?: Trace.RuntimeName;
}

/**
 * An authority a process is held to, with the process that owns it. Read through the owner while it is live, so a
 * grant to an ancestor reaches the calls its children make; the copy stands in once the owner is gone, and after a
 * restart, when the owner is not known.
 */
type HeldAuthority = {
  readonly owner: Process.ID | undefined;
  readonly authority: Process.Authority;
};

/** The authorities a live process is held to: its own (which `grant` extends) and those it inherited. */
type HeldAuthorities = {
  readonly own: Process.Authority | undefined;
  readonly inherited: readonly HeldAuthority[];
};

/** The process that spawns a child, whatever parent the child names: its authorities bind the child too. */
type Spawner = {
  readonly pid: Process.ID;
};

/** One revival of a saved process, shared by the callers that ask for it at once. */
type Revival = {
  readonly lock: Semaphore.Semaphore;
  /** How many callers run or wait. */
  callers: number;
  handle?: ProcessHandle.Impl<any, any, any>;
};

export class Impl implements Manager {
  readonly #idGenerator: ProcessIdGenerator;
  readonly #handles = new Map<Process.ID, ProcessHandle.Impl<any, any, any>>();
  /** The revivals under way: a second copy under one id would outlive the handle its children inherit from. */
  readonly #revivals = new Map<Process.ID, Revival>();
  /** Authorities of live processes: each one's own (which {@link grant} extends) and those it inherited. */
  readonly #authorities = new Map<Process.ID, HeldAuthorities>();
  /** The tool call each process runs for; a child runs for its parent's unless its spawn names one. */
  readonly #toolCalls = new Map<Process.ID, string>();
  readonly #verifier: Verifier.Api;
  /**
   * Live processes kept out of the durable store, each with the clear of its storage in {@link #memoryKvStore}; see
   * {@link markInMemory}.
   */
  readonly #inMemory = new Map<Process.ID, Effect.Effect<void>>();
  readonly #memoryKvStore = Effect.runSync(
    Effect.gen(function* () {
      return yield* KeyValueStore.KeyValueStore;
    }).pipe(Effect.provide(KeyValueStore.layerMemory)),
  );
  readonly #registry: Registry.AtomRegistry;
  readonly #kvStore: KeyValueStore.KeyValueStore;
  readonly #serviceBroker: ServiceBroker.ServiceBroker;
  readonly #handlerSet: OperationHandlerSet.OperationHandlerSet | undefined;
  readonly #traceSink: Trace.Sink;
  readonly #runtimeName: Trace.RuntimeName | undefined;
  readonly #store: ProcessStore;

  // Each entry still reaches its handle, so a late {@link attach} can read an exited process's result.
  readonly #finished: Process.Process[] = [];
  readonly #processTreeAtom: Atom.Writable<readonly Process.Process[]>;
  /**
   * Manager-level ephemeral trace hub (DX-1125). Every process's ephemeral messages are fanned out
   * here so {@link subscribeToTraceMessages} can stream them (filtered) without
   * attaching to individual handles.
   */
  readonly #traceSubscribers: Queue.Queue<Trace.Message>[] = [];
  readonly #lifecycleSemaphore = Effect.runSync(Semaphore.make(1));
  #shutDown = false;

  constructor(opts: ImplOpts) {
    this.#idGenerator = opts.idGenerator ?? UUIDProcessIdGenerator;
    this.#registry = opts.registry;
    this.#verifier = opts.verifier;
    this.#kvStore = opts.kvStore;
    this.#serviceBroker = opts.serviceBroker ?? ServiceBroker.empty;
    this.#handlerSet = opts.handlerSet;
    this.#traceSink = opts.traceSink;
    this.#runtimeName = opts.runtimeName;
    this.#store = new ProcessStore(opts.kvStore);
    this.#processTreeAtom = Atom.make<readonly Process.Process[]>([]);
    this.#registry.mount(this.#processTreeAtom);
  }

  get processTreeAtom(): Atom.Atom<readonly Process.Process[]> {
    return this.#processTreeAtom;
  }

  /**
   * Services a process spawns children through: a {@link Process.Manager} over this runtime whose spawns
   * default to the process as their parent and inherit its origin, and an `Operation.Service` running
   * each invocation as such a child.
   */
  #childServices(pid: Process.ID, origin: Database.Origin | undefined, tracer: Tracer.Tracer): Context.Context<never> {
    const manager: Process.Manager = {
      current: Process.current,
      processTree: Effect.sync(() => this.#registry.get(this.#processTreeAtom)),
      processTreeAtom: this.#processTreeAtom,
      list: (filter) => Process.listFromTree(Effect.sync(() => this.#registry.get(this.#processTreeAtom)))(filter),
      subscribeToTraceMessages: (filter) => this.subscribeToTraceMessages(filter),
      spawn: (definition, { location, ...options } = {}) =>
        location?.kind === 'edge'
          ? Effect.die(new Error('A process cannot spawn a remote process.'))
          : this.#spawn(
              processDefinition(definition),
              {
                origin,
                ...options,
                parentProcessId: 'parentProcessId' in options ? options.parentProcessId : pid,
              },
              // A detached child must not shed the authorities of the process that spawned it.
              { pid },
            ),
      handles: ({ location, ...options } = {}) =>
        location?.kind === 'edge'
          ? Effect.die(new Error('A process cannot list remote processes.'))
          : this.list(options),
      attach: (childPid, { location } = {}) =>
        location?.kind === 'edge'
          ? Effect.die(new Error('A process cannot attach to a remote process.'))
          : this.attach(childPid),
      // A target held to this process's authorities can never exceed them, so granting it cannot widen this process.
      grant: (target, grants) =>
        target !== pid && this.#inheritsFrom(target, pid)
          ? this.grant(target, grants)
          : Effect.die(new Error(`Process ${pid} may grant only to a process it spawned, not to ${target}.`)),
    };
    // The handler set is always present, so an operation process can look its handler up.
    let services = Context.make(Process.ManagerService, manager).pipe(
      Context.add(OperationHandlerSet.OperationHandlerProvider, this.operationHandlerSet),
    );
    if (this.#handlerSet) {
      services = services.pipe(Context.add(Operation.Service, ProcessOperationInvoker.make({ manager, tracer })));
    }
    return services;
  }

  subscribeToTraceMessages(filter: Trace.Filter): Stream.Stream<Trace.Message> {
    return Stream.unwrap(
      Effect.gen({ self: this }, function* () {
        const queue = yield* Effect.acquireRelease(Queue.unbounded<Trace.Message>(), (queue) =>
          Effect.sync(() => {
            const index = this.#traceSubscribers.indexOf(queue);
            if (index !== -1) {
              this.#traceSubscribers.splice(index, 1);
            }
          }).pipe(Effect.andThen(Queue.shutdown(queue))),
        );
        this.#traceSubscribers.push(queue);
        return Stream.fromQueue(queue).pipe(
          Stream.filter((message) => message.isEphemeral && Trace.matchesFilter(message, filter)),
        );
      }),
    );
  }

  /**
   * Fan an ephemeral trace message out to all local trace subscribers (DX-1125).
   */
  #pushEphemeralToHub(message: Trace.Message): void {
    for (const queue of this.#traceSubscribers) {
      Queue.offerUnsafe(queue, message);
    }
  }

  get operationHandlerSet(): OperationHandlerSet.OperationHandlerSet {
    return this.#handlerSet ?? OperationHandlerSet.empty;
  }

  #hasNonTerminalChildren(parentPid: Process.ID): boolean {
    for (const handle of this.#handles.values()) {
      if (handle.parentPid === parentPid && Impl.#isNonTerminal(handle)) {
        return true;
      }
    }
    return false;
  }

  #terminateChildren(parentPid: Process.ID): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      const children = [...this.#handles.values()].filter(
        (handle) => handle.parentPid === parentPid && Impl.#isNonTerminal(handle),
      );
      for (const child of children) {
        log('lifecycle: terminate child', { parentPid, childPid: child.pid });
        yield* child.terminate();
      }
    });
  }

  static #isNonTerminal(handle: ProcessHandle.Impl<any, any, any>): boolean {
    const { state } = handle.snapshotStatus();
    return !Process.isExited(state);
  }

  #buildProcessTreeSnapshot(): readonly Process.Process[] {
    return [
      ...this.#finished,
      ...[...this.#handles.values()].map((handle) => handle.snapshotProcessInfo(this.#authoritiesOf(handle.pid))),
    ];
  }

  #release(pid: Process.ID): void {
    const handle = this.#handles.get(pid);
    if (!handle) {
      return;
    }
    // Read before the entry goes, so the finished snapshot still lists what the process was held to.
    const authorities = this.#authoritiesOf(pid);
    this.#handles.delete(pid);
    this.#authorities.delete(pid);
    this.#toolCalls.delete(pid);
    const clearStorage = this.#inMemory.get(pid);
    this.#inMemory.delete(pid);
    if (clearStorage) {
      Effect.runSync(clearStorage);
    }
    this.#finished.push(handle.snapshotProcessInfo(authorities));
    if (this.#finished.length > FINISHED_PROCESS_RETENTION) {
      this.#finished.shift();
    }
    this.#refreshProcessTree();
  }

  #isFinished(pid: Process.ID): boolean {
    return this.#finished.some((info) => info.pid === pid);
  }

  #refreshProcessTree(): void {
    this.#registry.set(this.#processTreeAtom, this.#buildProcessTreeSnapshot());
  }

  /**
   * Suspends every live process handle and drops all in-memory manager state.
   * Durable records remain in KV for external {@link Process.Process.hydrate} after {@link startup}.
   */
  shutdown(): Effect.Effect<void> {
    return this.#lifecycleSemaphore.withPermits(1)(
      Effect.gen({ self: this }, function* () {
        if (this.#shutDown) {
          log('lifecycle: manager shutdown skipped (already shut down)');
          return;
        }
        const handleCount = this.#handles.size;
        if (handleCount > 0) {
          log('lifecycle: manager suspending', { handleCount, pids: [...this.#handles.keys()] });
          for (const handle of this.#handles.values()) {
            yield* handle.suspend();
          }
        }
        this.#handles.clear();
        this.#authorities.clear();
        for (const clearStorage of this.#inMemory.values()) {
          yield* clearStorage;
        }
        this.#inMemory.clear();
        this.#finished.length = 0;
        this.#shutDown = true;
        this.#refreshProcessTree();
        log('lifecycle: manager suspended', { suspended: handleCount });
      }),
    );
  }

  grant(pid: Process.ID, grants: readonly Grant.Grant[]): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      const held = this.#authorities.get(pid);
      if (!this.#handles.has(pid) || held?.own === undefined) {
        return yield* Effect.die(new Error(`Process ${pid} is not live or holds no authority of its own to extend.`));
      }
      const own: Process.Authority = { ...held.own, grants: [...held.own.grants, ...grants] };
      this.#authorities.set(pid, { ...held, own });
      // Inherited copies are read live only while their owner runs, so they must outlast it holding the new grants.
      const heirs: Process.ID[] = [];
      for (const [heir, heirHeld] of this.#authorities) {
        if (heirHeld.inherited.some(({ owner }) => owner === pid)) {
          this.#authorities.set(heir, {
            ...heirHeld,
            inherited: heirHeld.inherited.map((entry) => (entry.owner === pid ? { ...entry, authority: own } : entry)),
          });
          heirs.push(heir);
        }
      }
      this.#refreshProcessTree();
      // A no-op for a process kept in memory, which has no record.
      yield* this.#store.setAuthority(pid, own);
      for (const heir of heirs) {
        const inherited = this.#authorities.get(heir)?.inherited ?? [];
        yield* this.#store.setInheritedAuthorities(
          heir,
          inherited.map(({ authority }) => authority),
        );
      }
    });
  }

  /** Whether `target` is held to an authority `owner` owns, so `target` can never exceed `owner`. */
  #inheritsFrom(target: Process.ID, owner: Process.ID): boolean {
    return this.#authorities.get(target)?.inherited.some((held) => held.owner === owner) ?? false;
  }

  /** The authorities the process is held to, as they stand now. */
  #authoritiesOf(pid: Process.ID): readonly Process.Authority[] {
    return this.#heldAuthorities(pid).map(({ authority }) => authority);
  }

  /** Every authority the process is held to, each read through its owner while that is live: inherited, then its own. */
  #heldAuthorities(pid: Process.ID): readonly HeldAuthority[] {
    const held = this.#authorities.get(pid);
    if (held === undefined) {
      return [];
    }
    const inherited = held.inherited.map(({ owner, authority }) => ({
      owner,
      authority: (owner !== undefined ? this.#authorities.get(owner)?.own : undefined) ?? authority,
    }));
    return held.own !== undefined ? [...inherited, { owner: pid, authority: held.own }] : inherited;
  }

  /**
   * The broker, bound to this process's resolution context, for a definition that declares it: code a
   * process runs (a script, a code-mode `eval`) resolves services it cannot name up front. Only when
   * declared, so an ordinary handler still states every service it uses.
   */
  #brokerService(
    definition: { readonly services: readonly Context.Key<any, any>[] },
    context: ServiceBroker.ResolutionContext,
    metering: Budget.MeterOptions,
  ): Context.Context<never> {
    // Metered here rather than by the code that calls, so a call an operation makes for that code is priced too.
    return definition.services.some((tag) => tag.key === ServiceBroker.ServiceBroker.key)
      ? Context.make(
          ServiceBroker.ServiceBroker,
          Budget.meter(ServiceBroker.bind(this.#serviceBroker, context), metering),
        )
      : Context.empty();
  }

  /** What the calls of process `pid` are metered under: its trace, its tool call, and the session it works for. */
  #metering(pid: Process.ID, writer: Trace.Writer, annotations: Annotation.Dictionary): Budget.MeterOptions {
    const toolCallId = this.#toolCalls.get(pid);
    const subject = Annotation.getDictionary(annotations, Process.SessionAnnotation);
    return {
      writer,
      ...(toolCallId !== undefined ? { toolCallId } : {}),
      ...(Option.isSome(subject) ? { subject: String(subject.value) } : {}),
    };
  }

  /**
   * The admission check of a process: every authority it is held to must admit a call that declares requirements. A
   * refusal of a consentable requirement is put to the process's {@link Consent.Service}, when one resolves; granted
   * permissions are added to the refusing authority's owner, so they hold for later calls too.
   */
  #admission(pid: Process.ID, scope: Scope.Scope, context: ServiceBroker.ResolutionContext): Verifier.AdmissionApi {
    const deny = (op: Operation.Definition.Any, message: string, details: Record<string, unknown> = {}) =>
      Effect.die(new Operation.OperationDeniedError({ message, context: { key: op.meta.key, ...details } }));
    const withholds = (mutation: Operation.Mutation) =>
      this.#authoritiesOf(pid).some(({ withhold }) => withhold?.includes(mutation));
    return {
      isRestricted: () => this.#authoritiesOf(pid).some(({ withhold }) => !!withhold?.length),
      admit: (op, input) =>
        Effect.gen({ self: this }, function* () {
          const mutation = Operation.getMutationOf(op);
          if (mutation !== undefined && withholds(mutation)) {
            return yield* deny(op, `Operation "${op.meta.key}" is ${mutation}, which is not allowed here`);
          }
          if (Operation.getRequirements(op).length === 0) {
            return;
          }
          const held = this.#heldAuthorities(pid);
          if (held.length === 0) {
            return yield* deny(
              op,
              `Operation "${op.meta.key}" requires permissions and the invoking process holds none`,
            );
          }
          for (const { owner, authority } of held) {
            // Each consent covers the one requirement it was asked for, so the others are still checked after it.
            const allowedOnce: number[] = [];
            const asked = new Set<number>();
            while (true) {
              const current = (owner !== undefined ? this.#authorities.get(owner)?.own : undefined) ?? authority;
              const verdict = yield* this.#verifier.check({ authority: current, op, input, except: allowedOnce });
              if (verdict._tag === 'Admitted') {
                break;
              }
              const refusal = { command: verdict.requirement.command, reason: verdict.reason.kind };
              if (!verdict.requirement.consentable || asked.has(verdict.index)) {
                return yield* deny(op, verdict.message, refusal);
              }
              asked.add(verdict.index);
              const consent = yield* ServiceBroker.resolve(Consent.Service, context).pipe(
                Effect.provideService(ServiceBroker.ServiceBroker, this.#serviceBroker),
                Effect.provideService(Scope.Scope, scope),
                Effect.option,
              );
              if (Option.isNone(consent)) {
                return yield* deny(op, verdict.message, refusal);
              }
              const answer = yield* consent.value.ask({
                principal: current.principal,
                requirement: verdict.requirement,
                op,
                input,
              });
              if (answer._tag === 'Declined') {
                return yield* deny(op, `Operation "${op.meta.key}" was declined`, { ...refusal, reason: 'declined' });
              }
              if (answer._tag === 'Once') {
                allowedOnce.push(verdict.index);
              } else {
                if (owner === undefined || !this.#handles.has(owner)) {
                  return yield* deny(op, verdict.message, refusal);
                }
                yield* this.grant(owner, answer.grants);
              }
            }
          }
        }),
    };
  }

  startup(): Effect.Effect<void> {
    return this.#lifecycleSemaphore.withPermits(1)(
      Effect.sync(() => {
        if (!this.#shutDown) {
          log('lifecycle: manager startup skipped (not shut down)');
          return;
        }
        this.#shutDown = false;
        this.#refreshProcessTree();
        log('lifecycle: manager started');
      }),
    );
  }

  spawn<I, O, _Rpcs extends Rpc.Any>(
    definition: Operation.Durable<I, O, any, _Rpcs> | Operation.ScriptDefinition<I, O>,
    options?: Process.SpawnOptions,
  ): Effect.Effect<Process.Process<I, O, _Rpcs>> {
    return this.#spawn(processDefinition(definition), options, undefined);
  }

  #spawn<I, O, _Rpcs extends Rpc.Any>(
    definition: Operation.Durable<I, O, any, _Rpcs>,
    options: Process.SpawnOptions | undefined,
    spawner: Spawner | undefined,
  ): Effect.Effect<Process.Process<I, O, _Rpcs>> {
    return Effect.gen({ self: this }, function* () {
      const id = this.#idGenerator();
      log('lifecycle: spawn', {
        pid: id,
        key: definition.key,
        parentPid: options?.parentProcessId,
        name: options?.name,
      });
      const scope = yield* Scope.make();
      const dispatchContext = yield* EffectEx.contextWithoutParentSpan();
      const tracer = yield* Effect.tracer;
      const outputQueue = yield* Queue.unbounded<ProcessHandle.OutputItem<O>>();

      // A child follows its parent, so a persisted parent still hears back from it after a restart.
      const persisted =
        options?.parentProcessId !== undefined ? !this.#inMemory.has(options.parentProcessId) : !isInMemory(definition);
      const storage = storageServiceLayer(persisted ? this.#kvStore : this.#memoryKvStore, `process/${id}/`);
      if (!persisted) {
        this.#inMemory.set(id, storage.clear());
      }

      const parentOption = Option.fromNullishOr(options?.parentProcessId);

      const parentHandle =
        options?.parentProcessId !== undefined ? this.#handles.get(options.parentProcessId) : undefined;
      const environment: Process.Environment = {
        ...(parentHandle !== undefined ? parentHandle.environment : {}),
        ...options?.environment,
      };
      // A child is held to its spawner's and its parent's authorities, read through their owners; its own comes last.
      // A spawner that holds none may make no call that declares requirements, so neither may its child, whatever
      // authority it asks for.
      const spawnerHoldsNone = spawner !== undefined && this.#heldAuthorities(spawner.pid).length === 0;
      const inherited = spawnerHoldsNone
        ? []
        : [
            ...new Map(
              [
                ...(spawner !== undefined ? this.#heldAuthorities(spawner.pid) : []),
                ...(options?.parentProcessId !== undefined ? this.#heldAuthorities(options.parentProcessId) : []),
              ].map((held) => [held.owner ?? held.authority, held] as const),
            ).values(),
          ];
      const authority = spawnerHoldsNone ? undefined : options?.authority;
      if (authority !== undefined || inherited.length > 0) {
        this.#authorities.set(id, { own: authority, inherited });
      }

      const resolutionContext: Service.LifecycleScope = {
        space: environment.space,
        conversation: environment.conversation,
        process: id,
      };

      let handleRef: ProcessHandle.Impl<I, O, any> | null = null;

      const annotations = Annotation.buildDictionary((dictionary) => {
        // A child works for the same session, agent and thread as its parent unless the spawn names its own.
        if (parentHandle !== undefined) {
          const inherit = <T>(annotation: Annotation.Annotation<T>) =>
            Option.map(Annotation.getDictionary(parentHandle.params.annotations, annotation), (value) =>
              Annotation.setDictionary(dictionary, annotation, value),
            );
          inherit(Process.SessionAnnotation);
          inherit(Process.AgentAnnotation);
          inherit(Process.ThreadAnnotation);
        }
        if (options?.target != null) {
          Annotation.setDictionary(dictionary, Process.TargetAnnotation, options.target);
        }
        if (options?.notify != null) {
          Annotation.setDictionary(dictionary, Process.NotifyAnnotation, options.notify);
        }
        if (options?.annotations) {
          Object.assign(dictionary, options.annotations);
        }
      });
      const params: Process.Params = {
        name: options?.name ?? null,
        annotations,
      };

      const ctx: Operation.DurableContext<I, O> = {
        id,
        params,
        succeed: () => {
          handleRef?.requestSucceed();
        },
        fail: (error: Error) => {
          handleRef?.requestFail(error);
        },
        submitOutput: (output: O) => {
          handleRef?.requestSubmitOutput(output);
        },
        setAlarm: (timeout?: number) => handleRef?.requestAlarm(timeout) ?? Effect.void,
      };

      // One controller per run, fired by {@link ProcessHandle.Impl.terminate} — the
      // local counterpart of the EDGE-provided Cancellation service.
      const cancellation = new AbortController();
      const origin = resolveOrigin(environment, options?.origin);
      const trace = createProcessTraceService({
        pid: id,
        parentPid: options?.parentProcessId,
        processName: params.name ?? undefined,
        traceMeta: options?.traceMeta,
        runtimeName: this.#runtimeName,
        space: environment.space,
        sink: this.#traceSink,
        onEphemeral: (message) => {
          handleRef?.pushEphemeral(message);
          this.#pushEphemeralToHub(message);
        },
      });
      const toolCallId =
        options?.traceMeta?.toolCallId ??
        (options?.parentProcessId !== undefined ? this.#toolCalls.get(options.parentProcessId) : undefined);
      if (toolCallId !== undefined) {
        this.#toolCalls.set(id, toolCallId);
      }
      let builtinCtx = originContext(origin).pipe(
        Context.add(Process.EnvironmentService, environment),
        Context.add(StorageService.StorageService, storage),
        Context.add(Scope.Scope, scope),
        Context.add(Cancellation.Service, { signal: cancellation.signal }),
        Context.add(Trace.TraceService, trace),
      );

      builtinCtx = builtinCtx.pipe(Context.add(Verifier.Admission, this.#admission(id, scope, resolutionContext)));
      builtinCtx = Context.merge(
        builtinCtx,
        this.#brokerService(definition, resolutionContext, this.#metering(id, trace, annotations)),
      );
      builtinCtx = Context.merge(builtinCtx, this.#childServices(id, origin, tracer));

      const builtinTagKeys = new Set([
        Process.EnvironmentService.key,
        Verifier.Admission.key,
        StorageService.key,
        Scope.Scope.key,
        Trace.TraceService.key,
        Operation.Service.key,
        Process.ManagerService.key,
        OperationHandlerSet.OperationHandlerProvider.key,
        Cancellation.Service.key,
        ServiceBroker.ServiceBroker.key,
      ]);
      const externalServices = definition.services.filter((tag: Context.Key<any, any>) => !builtinTagKeys.has(tag.key));

      let serviceCtx: Context.Context<never> = Context.empty() as Context.Context<never>;
      if (externalServices.length > 0) {
        serviceCtx = yield* ServiceBroker.resolveAll(externalServices, resolutionContext).pipe(
          Effect.provideService(ServiceBroker.ServiceBroker, this.#serviceBroker),
          Effect.provideService(Scope.Scope, scope),
          Effect.orDie,
        );
      }
      serviceCtx = Context.merge(
        serviceCtx,
        yield* resolveOptional(definition.optionalServices ?? [], resolutionContext).pipe(
          Effect.provideService(ServiceBroker.ServiceBroker, this.#serviceBroker),
          Effect.provideService(Scope.Scope, scope),
        ),
      );
      markWork('process.services-resolved');

      const fullCtx = Context.merge(builtinCtx, serviceCtx);

      const handler = yield* definition.create(ctx).pipe(Effect.provide(fullCtx as Context.Context<any>));
      markWork('process.created');

      const onFinished = (state: Process.State, cause?: Cause.Cause<never>): Effect.Effect<void> =>
        Effect.gen({ self: this }, function* () {
          log('lifecycle: ended', { pid: handle.pid, state });
          if (handle.parentPid !== null) {
            const parentHandle = this.#handles.get(handle.parentPid);
            if (parentHandle) {
              log('lifecycle: notify parent', { parentPid: handle.parentPid, childPid: handle.pid });
              yield* parentHandle.requestChildEvent({
                _tag: 'exited',
                pid: handle.pid,
                result: cause ? Exit.failCause(cause) : Exit.succeed(undefined),
              });
            } else if (!this.#isFinished(handle.parentPid)) {
              log.warn('lifecycle: parent missing for child exit', {
                parentPid: handle.parentPid,
                childPid: handle.pid,
              });
            }
          }
        });

      // Persistence adapter bound to this process id.
      const persistence = persisted
        ? {
            setAlarm: (dueAt: number | null) => this.#store.setAlarm(id, dueAt),
            setState: (state: Process.State) => this.#store.setState(id, state),
            removeEvent: (seq: number) => this.#store.removeEvent(id, seq),
            appendEvent: (event: import('./process-store.ts').PersistedEventInput) =>
              this.#store.appendEvent(id, event),
            deleteRecord: () =>
              this.#store.deleteProcess(id).pipe(Effect.tap(() => Effect.sync(() => this.#release(id)))),
          }
        : {
            setAlarm: () => Effect.void,
            setState: () => Effect.void,
            removeEvent: () => Effect.void,
            appendEvent: () => Effect.succeed(0),
            deleteRecord: () => Effect.sync(() => this.#release(id)),
          };

      // Operation.makeDurable spreads opts into the definition object at runtime; cast is safe at this boundary.
      const defRaw = definition as unknown as { input: Schema.Codec<I, any, never> };
      // Fall back to null rather than crashing if the input cannot be persisted. The durable
      // store JSON-serializes this value, and a successful schema encode does not guarantee
      // JSON-safety (e.g. Schema.Any passes a live reference straight through), so round-trip
      // through JSON and degrade to null when it is not serializable. The handler still receives
      // the original typed value; re-delivery after restart sees null — best-effort by design.
      const encodeInput = (input: I): Effect.Effect<unknown> =>
        Schema.encodeEffect(defRaw.input)(input).pipe(
          Effect.flatMap((encoded) => Effect.try((): unknown => JSON.parse(JSON.stringify(encoded)))),
          Effect.orElseSucceed(() => null),
        );

      // In-memory RPC control plane: a no-serialization client/server pair bound to the
      // process scope, dispatching to the handlers the process declared via `create()`.
      const rpcClient = yield* makeLoopbackRpcClient(definition.rpcs, handler.rpcHandlers, scope);

      const handle = new ProcessHandle.Impl<I, O, any>(
        id,
        Option.getOrNull(parentOption),
        handler,
        scope,
        fullCtx,
        dispatchContext,
        this.#registry,
        outputQueue,
        storage,
        definition.key,
        params,
        environment,
        this.#traceSink,
        rpcClient,
        onFinished,
        () => this.#refreshProcessTree(),
        () => this.#hasNonTerminalChildren(id),
        () => this.#terminateChildren(id),
        persistence,
        false,
        // Encoded only to be stored, so a process kept in memory hands its input straight through.
        persisted ? encodeInput : undefined,
        undefined,
        cancellation,
      );
      handleRef = handle;
      this.#handles.set(id, handle);
      this.#refreshProcessTree();

      // Write the initial durable record, spawn event included, before running onSpawn: one write
      // rather than a put and a read-modify-write, since each is an IndexedDB round trip on the
      // turn's critical path. The seq is passed to runOnSpawn so it's removed when the handler settles.
      const spawnSeq = 1;
      if (persisted) {
        yield* this.#store.putProcess({
          id,
          key: definition.key,
          params: { name: params.name ?? null, annotations: params.annotations },
          environment: { space: environment.space, conversation: environment.conversation },
          parentId: Option.getOrNull(parentOption),
          ...(origin !== undefined ? { origin } : {}),
          ...(authority !== undefined ? { authority } : {}),
          ...(inherited.length > 0 ? { inheritedAuthorities: inherited.map((held) => held.authority) } : {}),
          state: Process.State.RUNNING,
          alarmDueAt: null,
          events: [{ _tag: 'spawn', seq: spawnSeq }],
        });
        markWork('process.persisted');
      }
      yield* handle.runOnSpawn(spawnSeq);
      markWork('process.started');
      log('lifecycle: started', { pid: id, key: definition.key });

      // Runtime→public boundary: the live handle stores its RPC client untyped (`RpcClient<any>`),
      // while the public surface is the precise `Process.Process<I, O, _Rpcs>`. `RpcClient` is invariant, so
      // bridging the two requires a cast here (see design spec §4.4).
      return handle as unknown as Process.Process<I, O, _Rpcs>;
    }).pipe(Effect.withSpan('ProcessManager.spawn', { attributes: { [SpanAttributes.PROCESS.key]: definition.key } }));
  }

  /**
   * Re-hydrates a persisted process record into a live handle without running onSpawn.
   */
  #rehydrate(
    record: PersistedProcess,
    definition: Operation.Durable<any, any, any, any>,
  ): Effect.Effect<ProcessHandle.Impl<any, any, any>> {
    return Effect.gen({ self: this }, function* () {
      const id = record.id;
      log('lifecycle: rehydrate', { pid: id, key: record.key });

      const scope = yield* Scope.make();
      const dispatchContext = yield* EffectEx.contextWithoutParentSpan();
      const tracer = yield* Effect.tracer;
      const outputQueue = yield* Queue.unbounded<ProcessHandle.OutputItem<any>>();
      const storage = storageServiceLayer(this.#kvStore, `process/${id}/`);

      const parentOption = Option.fromNullishOr(record.parentId);
      // Deserialization boundary: schema stores space/conversation as plain strings;
      // cast back to opaque branded types.
      const environment: Process.Environment = {
        space: record.environment.space as SpaceId | undefined,
        conversation: record.environment.conversation as URI.URI | undefined,
      };

      const resolutionContext: Service.LifecycleScope = {
        space: environment.space,
        conversation: environment.conversation,
        process: id,
      };

      let handleRef: ProcessHandle.Impl<any, any, any> | null = null;

      const params: Process.Params = {
        name: record.params.name,
        annotations: record.params.annotations,
      };

      const ctx: Operation.DurableContext<any, any> = {
        id,
        params,
        succeed: () => {
          handleRef?.requestSucceed();
        },
        fail: (error: Error) => {
          handleRef?.requestFail(error);
        },
        submitOutput: (output: any) => {
          handleRef?.requestSubmitOutput(output);
        },
        setAlarm: (timeout?: number) => handleRef?.requestAlarm(timeout) ?? Effect.void,
      };

      const cancellation = new AbortController();
      const origin = resolveOrigin(environment, record.origin);
      const trace = createProcessTraceService({
        pid: id,
        parentPid: record.parentId ?? undefined,
        processName: params.name ?? undefined,
        runtimeName: this.#runtimeName,
        space: environment.space,
        sink: this.#traceSink,
        onEphemeral: (message) => {
          handleRef?.pushEphemeral(message);
          this.#pushEphemeralToHub(message);
        },
      });
      let builtinCtx = originContext(origin).pipe(
        Context.add(Process.EnvironmentService, environment),
        Context.add(StorageService.StorageService, storage),
        Context.add(Scope.Scope, scope),
        Context.add(Cancellation.Service, { signal: cancellation.signal }),
        Context.add(Trace.TraceService, trace),
      );

      // Authorities are data, so a rehydrated process is held to the same ones; which process owned an inherited one is
      // not known after a restart, so its copy stands.
      if (record.authority !== undefined || (record.inheritedAuthorities?.length ?? 0) > 0) {
        this.#authorities.set(id, {
          own: record.authority,
          inherited: (record.inheritedAuthorities ?? []).map((authority) => ({ owner: undefined, authority })),
        });
      }
      builtinCtx = builtinCtx.pipe(Context.add(Verifier.Admission, this.#admission(id, scope, resolutionContext)));
      builtinCtx = Context.merge(
        builtinCtx,
        this.#brokerService(definition, resolutionContext, this.#metering(id, trace, params.annotations)),
      );
      builtinCtx = Context.merge(builtinCtx, this.#childServices(id, origin, tracer));

      const builtinTagKeys = new Set([
        Process.EnvironmentService.key,
        Verifier.Admission.key,
        StorageService.key,
        Scope.Scope.key,
        Trace.TraceService.key,
        Operation.Service.key,
        Process.ManagerService.key,
        OperationHandlerSet.OperationHandlerProvider.key,
        Cancellation.Service.key,
        ServiceBroker.ServiceBroker.key,
      ]);
      const externalServices = definition.services.filter((tag: Context.Key<any, any>) => !builtinTagKeys.has(tag.key));

      let serviceCtx: Context.Context<never> = Context.empty() as Context.Context<never>;
      if (externalServices.length > 0) {
        serviceCtx = yield* ServiceBroker.resolveAll(externalServices, resolutionContext).pipe(
          Effect.provideService(ServiceBroker.ServiceBroker, this.#serviceBroker),
          Effect.provideService(Scope.Scope, scope),
          Effect.orDie,
        );
      }
      serviceCtx = Context.merge(
        serviceCtx,
        yield* resolveOptional(definition.optionalServices ?? [], resolutionContext).pipe(
          Effect.provideService(ServiceBroker.ServiceBroker, this.#serviceBroker),
          Effect.provideService(Scope.Scope, scope),
        ),
      );

      const fullCtx = Context.merge(builtinCtx, serviceCtx);
      const handler = yield* definition.create(ctx).pipe(Effect.provide(fullCtx as Context.Context<any>));

      const onFinished = (state: Process.State, cause?: Cause.Cause<never>): Effect.Effect<void> =>
        Effect.gen({ self: this }, function* () {
          log('lifecycle: ended', { pid: handle.pid, state });
          if (handle.parentPid !== null) {
            const parentHandle = this.#handles.get(handle.parentPid);
            if (parentHandle) {
              log('lifecycle: notify parent', { parentPid: handle.parentPid, childPid: handle.pid });
              yield* parentHandle.requestChildEvent({
                _tag: 'exited',
                pid: handle.pid,
                result: cause ? Exit.failCause(cause) : Exit.succeed(undefined),
              });
            }
          }
        });

      const persistence = {
        setAlarm: (dueAt: number | null) => this.#store.setAlarm(id, dueAt),
        setState: (state: Process.State) => this.#store.setState(id, state),
        removeEvent: (seq: number) => this.#store.removeEvent(id, seq),
        appendEvent: (event: import('./process-store.ts').PersistedEventInput) => this.#store.appendEvent(id, event),
        deleteRecord: () => this.#store.deleteProcess(id).pipe(Effect.tap(() => Effect.sync(() => this.#release(id)))),
      };

      // Operation.makeDurable spreads opts into the definition object at runtime; cast is safe at this boundary.
      const defRaw = definition as unknown as { input: Schema.Codec<any, any, never> };
      const encodeInput = (input: any): Effect.Effect<unknown> =>
        Schema.encodeEffect(defRaw.input)(input).pipe(Effect.orDie);

      const rpcClient = yield* makeLoopbackRpcClient(definition.rpcs, handler.rpcHandlers, scope);

      const handle = new ProcessHandle.Impl<any, any, any>(
        id,
        Option.getOrNull(parentOption),
        handler,
        scope,
        fullCtx,
        dispatchContext,
        this.#registry,
        outputQueue,
        storage,
        definition.key,
        params,
        environment,
        this.#traceSink,
        rpcClient,
        onFinished,
        () => this.#refreshProcessTree(),
        () => this.#hasNonTerminalChildren(id),
        () => this.#terminateChildren(id),
        persistence,
        true, // restoring — suppresses onSpawn
        encodeInput,
        record.state, // hydrate the persisted state instead of defaulting to RUNNING
        cancellation,
      );
      handleRef = handle;
      this.#handles.set(id, handle);
      this.#refreshProcessTree();

      // Re-arm a still-pending alarm.
      if (record.alarmDueAt !== null) {
        yield* handle.rearmAlarm(record.alarmDueAt);
      }

      // Re-deliver events that never settled (interrupted by shutdown), in seq order.
      // Forked so hydrate returns immediately; handlers run on the process scope like normal inputs.
      const pendingEvents = [...record.events].sort((a, b) => a.seq - b.seq);
      if (pendingEvents.length > 0) {
        log('lifecycle: redeliver pending events', { pid: id, count: pendingEvents.length });
        yield* Effect.forkIn(
          Effect.forEach(pendingEvents, (event) => handle.redeliver(event, definition), { discard: true }),
          scope,
        );
      }

      return handle;
    }).pipe(Effect.withSpan('ProcessManager.rehydrate'));
  }

  /** The processes being revived now. */
  get reviving(): readonly Process.ID[] {
    return [...this.#revivals.keys()];
  }

  #hydrateFromDefinition<I, O, Rpcs extends Rpc.Any = never>(
    id: Process.ID,
    definition: Operation.Durable<I, O, any, any>,
  ): Effect.Effect<Process.Process<I, O, Rpcs>> {
    return Effect.acquireUseRelease(
      Effect.sync(() => this.#joinRevival(id)),
      (revival) => revival.lock.withPermits(1)(this.#revive<I, O, Rpcs>(id, definition, revival)),
      (revival) =>
        Effect.sync(() => {
          // Kept while a caller waits for it, as a new one would let another caller past the lock.
          if (--revival.callers === 0) {
            this.#revivals.delete(id);
          }
        }),
    ).pipe(
      Effect.withSpan('ProcessManager.hydrate', {
        attributes: { [SpanAttributes.PROCESS.id]: id, [SpanAttributes.PROCESS.key]: definition.key },
      }),
    );
  }

  #joinRevival(id: Process.ID): Revival {
    const revival = this.#revivals.get(id) ?? { lock: Semaphore.makeUnsafe(1), callers: 0 };
    this.#revivals.set(id, revival);
    revival.callers++;
    return revival;
  }

  #revive<I, O, Rpcs extends Rpc.Any = never>(
    id: Process.ID,
    definition: Operation.Durable<I, O, any, any>,
    revival: Revival,
  ): Effect.Effect<Process.Process<I, O, Rpcs>> {
    return Effect.gen({ self: this }, function* () {
      // A revived process may end, and leave the live ones, before a caller that waited for it gets here.
      const existing = this.#handles.get(id) ?? revival.handle;
      if (existing) {
        log('lifecycle: hydrate skipped (already live)', { pid: id });
        yield* existing.hydrate(definition);
        return existing as unknown as Process.Process<I, O, Rpcs>;
      }

      const record = yield* this.#store.getProcess(id);
      if (record === undefined) {
        return yield* Effect.die(new Error(`No persisted process record: ${id}`));
      }

      if (record.key !== definition.key) {
        return yield* Effect.die(
          new Error(`Process definition key mismatch for ${id}: expected "${record.key}", got "${definition.key}"`),
        );
      }

      if (Process.isExited(record.state)) {
        yield* this.#store.deleteProcess(id);
        return yield* Effect.die(new Error(`Cannot hydrate terminal process: ${id}`));
      }

      log('lifecycle: hydrate', { pid: id, key: record.key });
      const handle = yield* this.#rehydrate(record, definition);
      revival.handle = handle;
      return handle as unknown as Process.Process<I, O, Rpcs>;
    });
  }

  /**
   * Terminates a persisted process that is not live by deleting its record (and those of its
   * dormant descendants), so a caller can discard it without hydrating it first.
   */
  #discardRecord(id: Process.ID): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      // Read before anything is torn down: `terminate` deletes records, and a live termination only
      // walks children in `#handles` — a process hydrated between the listing and this call would
      // otherwise leave its still-dormant descendants in storage to be rediscovered later.
      log('lifecycle: discard record', { pid: id });
      const persisted = yield* this.#store.listProcesses();
      const doomed = new Set<Process.ID>([id]);
      // Records carry no child index, so walk the flat list until it stops growing.
      for (let added = true; added;) {
        added = false;
        for (const record of persisted) {
          if (record.parentId !== null && doomed.has(record.parentId) && !doomed.has(record.id)) {
            doomed.add(record.id);
            added = true;
          }
        }
      }

      for (const pid of doomed) {
        const child = this.#handles.get(pid);
        if (child) {
          yield* child.terminate();
        } else {
          yield* this.#store.deleteProcess(pid);
        }
      }
    }).pipe(Effect.withSpan('ProcessManager.discardRecord'));
  }

  attach<I, O, Rpcs extends Rpc.Any = never>(id: Process.ID): Effect.Effect<Process.Process<I, O, Rpcs>> {
    return Effect.gen({ self: this }, function* () {
      const handle = this.#handles.get(id);
      if (handle) {
        log('lifecycle: attached', { key: handle.key, state: handle.snapshotStatus().state });
        return handle as unknown as Process.Process<I, O, Rpcs>;
      }
      const finished = this.#finished.find((process) => process.pid === id);
      if (finished) {
        log('lifecycle: attached', { key: finished.key, state: finished.state });
        return finished;
      }
      log('lifecycle: attach failed (not found)', { pid: id });
      return yield* Effect.die(new Error(`Process not found: ${id}`));
    });
  }

  list(options?: Process.ListOptions): Effect.Effect<readonly Process.Any[]> {
    return Effect.gen({ self: this }, function* () {
      const results: Process.Any[] = [];
      const seenIds = new Set<Process.ID>();

      for (const handle of this.#handles.values()) {
        if (
          !matchesListOptions(
            {
              key: handle.key,
              parentId: handle.parentPid,
              state: handle.snapshotStatus().state,
              annotations: handle.params.annotations,
            },
            options,
          )
        ) {
          continue;
        }
        results.push(handle);
        seenIds.add(handle.pid);
      }

      const persisted = yield* this.#store.listProcesses();
      for (const record of persisted) {
        if (seenIds.has(record.id)) {
          continue;
        }
        if (Process.isExited(record.state)) {
          continue;
        }
        if (
          !matchesListOptions(
            {
              key: record.key,
              parentId: record.parentId,
              state: record.state,
              annotations: record.params.annotations,
            },
            options,
          )
        ) {
          continue;
        }
        results.push(
          new DormantHandle(
            record,
            (definition) => this.#hydrateFromDefinition<unknown, unknown, any>(record.id, definition),
            () => this.#discardRecord(record.id),
          ),
        );
      }

      return results;
    });
  }

  runAllProcessesToCompletion(): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      const handles = [...this.#handles.values()];
      log('lifecycle: await all processes', { count: handles.length });
      yield* Effect.forEach(handles, (handle) => handle.runToCompletion(), {
        concurrency: 'unbounded',
        discard: true,
      });
    });
  }
}

/**
 * Read-only handle view of a persisted process that is not currently live.
 * Returned by {@link Impl.list} until {@link Process.Process.hydrate} is called.
 */
class DormantHandle<I, O> implements Process.Process<I, O, any> {
  readonly pid: Process.ID;
  readonly parentPid: Process.ID | null;
  readonly key: string;
  readonly params: Process.Params;
  readonly environment: Process.Environment;
  readonly state: Process.State;
  readonly error = null;
  // A dormant record carries no run history; these read as a process that has not run yet.
  readonly startedAt = 0;
  readonly completedAt = Option.none<number>();
  readonly metrics = { wallTime: 0, inputCount: 0, outputCount: 0 };
  readonly status: Process.Status;
  readonly statusAtom: Atom.Atom<Process.Status>;
  /** Carried on the persisted record, so a dormant handle still reports a pending alarm. */
  readonly alarmDueAt: number | null;
  // Dormant handles expose no live RPC surface; the empty client serves no requests. Stored untyped
  // (`RpcClient<any>`) so the dormant handle is assignable to `Process.Any` (see design spec §4.4).
  readonly rpc: RpcClient.RpcClient<any> = EMPTY_RPC_CLIENT;
  readonly #rehydrate: (definition: Operation.Durable<I, O, any, any>) => Effect.Effect<Process.Process<I, O, any>>;
  readonly #discard: () => Effect.Effect<void>;

  constructor(
    record: PersistedProcess,
    rehydrate: (definition: Operation.Durable<I, O, any, any>) => Effect.Effect<Process.Process<I, O, any>>,
    discard: () => Effect.Effect<void>,
  ) {
    this.#rehydrate = rehydrate;
    this.#discard = discard;
    this.pid = record.id;
    this.parentPid = record.parentId;
    this.key = record.key;
    this.params = {
      name: record.params.name,
      annotations: record.params.annotations,
    };
    this.environment = {
      space: record.environment.space as SpaceId | undefined,
      conversation: record.environment.conversation as URI.URI | undefined,
    };
    this.state = record.state;
    this.status = {
      state: record.state,
      exit: Option.none(),
      startedAt: new Date(0),
      completedAt: Option.none(),
    };
    this.statusAtom = Atom.make(this.status);
    this.alarmDueAt = record.alarmDueAt;
  }

  hydrate = (definition: Operation.Durable<I, O, any, any>): Effect.Effect<Process.Process<I, O, any>> =>
    this.#rehydrate(definition);

  submitInput = (): Effect.Effect<void> => Effect.die(new Error('Process not hydrated'));

  subscribeOutputs = (): Stream.Stream<O> => Stream.die(new Error('Process not hydrated'));

  subscribeEphemeral = (): Stream.Stream<Trace.Message> => Stream.die(new Error('Process not hydrated'));

  // Terminating without hydrating is the point: a caller discarding a stale process (e.g. one whose
  // immutable spawn annotations no longer match) must not have to boot it first just to kill it.
  terminate = (): Effect.Effect<void> => this.#discard();

  runToCompletion = (): Effect.Effect<void> => Effect.die(new Error('Process not hydrated'));

  runUntilSettled = (): Effect.Effect<void> => Effect.die(new Error('Process not hydrated'));

  runAndExit = (): Stream.Stream<O> => Stream.die(new Error('Process not hydrated'));
}

/**
 * Scoped layer that provides {@link ProcessManagerService}.
 * On scope close, the manager's `shutdown()` runs (layer finalizer), suspending
 * process state so it can be hydrated on the next boot.
 *
 * The {@link Process.ManagerService} is provided separately by the aggregate
 * {@link UnifiedProcessManager.layer}, which dispatches across this local manager and the remote
 * ({@link RemoteProcessManager.Service}) one.
 *
 * Requires KeyValueStore, ServiceBroker, OperationHandlerSet.OperationHandlerProvider,
 * and Registry.AtomRegistry from the environment.
 */
export const layer = (opts?: {
  idGenerator?: ProcessIdGenerator;
  /**
   * Runtime name stamped on every trace message emitted by processes spawned by this manager.
   * See {@link Trace.CommonRuntimeName} for well-known values.
   */
  runtimeName?: Trace.RuntimeName;
}): Layer.Layer<
  ProcessManagerService,
  never,
  | Verifier.Service
  | KeyValueStore.KeyValueStore
  | ServiceBroker.ServiceBroker
  | OperationHandlerSet.OperationHandlerProvider
  | Registry.AtomRegistry
  | Trace.TraceSink
> =>
  Layer.effectContext(
    Effect.gen(function* () {
      const kvStore = yield* KeyValueStore.KeyValueStore;
      const serviceBroker = yield* ServiceBroker.ServiceBroker;

      const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
      const registry = yield* Registry.AtomRegistry;
      const traceSink = yield* Trace.TraceSink;
      const verifier = yield* Verifier.Service;

      const manager = new Impl({
        registry,
        verifier,
        kvStore,
        traceSink,
        serviceBroker,
        handlerSet,
        idGenerator: opts?.idGenerator,
        runtimeName: opts?.runtimeName,
      });

      yield* Effect.addFinalizer(() => manager.shutdown());

      return Context.make(ProcessManagerService, manager);
    }),
  );
