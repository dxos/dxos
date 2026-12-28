//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import * as Semaphore from 'effect/Semaphore';
import * as Stream from 'effect/Stream';

import { SessionConfig } from '@dxos/ai';
import {
  AiContext,
  ChatLock,
  type DelegationStrategy,
  type MakeTurnProducer,
  type ThreadingOptions,
  TrajectoryStore,
} from '@dxos/assistant';
import { Verifier } from '@dxos/compute-runtime';
import * as Agent from '@dxos/compute/Agent';
import type * as Hook from '@dxos/compute/Hook';
import type * as Instructions from '@dxos/compute/Instructions';
import * as Process from '@dxos/compute/Process';
import * as Skill from '@dxos/compute/Skill';
import * as Trace from '@dxos/compute/Trace';
import { Annotation, Database, Feed, Obj, Ref, Registry } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN, EID, type SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';

import { type DelegationPlan, prepareAgentDelegation, prepareSessionDelegation } from './delegation.ts';
import * as EventRouter from './EventRouter.ts';
import { type McpEndpointOf } from './mcp-servers.ts';
import {
  type AgentInput,
  type ExtensionOptions,
  SESSION_PROCESS_KEY,
  SessionProcess,
  type SessionProcessDefinition,
} from './session-process.ts';

/** Live handle to a spawned agent process, carrying its `Agent.SessionControlRpcs`. */
type AgentHandle = Process.Process<AgentInput, void, Agent.SessionControlRpc>;

/** What a turn carries besides its content; see {@link Agent.Event}. */
export type PromptOptions = Pick<Agent.Event, 'sender' | 'annotations'> & { readonly thread?: Agent.Thread };

/**
 * A session with the `Agent` verbs bound to it, for callers (mostly tests) that drive one session at a time.
 */
export interface SessionHandle {
  readonly chat: Agent.Session;
  readonly feed: Feed.Feed;
  getContext: () => Effect.Effect<Ref.Ref<Obj.Unknown>[], never, Database.Service>;
  addContext: (context: Ref.Ref<Obj.Unknown>[]) => Effect.Effect<void, never, Database.Service>;
  submitPrompt: (prompt: Agent.Event['content'], options?: PromptOptions) => Effect.Effect<void>;
  readonly running: Atom.Atom<boolean>;
  waitForCompletion: () => Effect.Effect<void>;
  terminate: () => Effect.Effect<void>;
  subscribeEphemeral: (options?: Process.SubscribeEphemeralOptions) => Stream.Stream<Trace.Message>;
}

/**
 * Opens `chat` and binds the `Agent` verbs to it.
 */
export const bindSession = Effect.fnUntraced(function* (chat: Agent.Session, options?: Agent.OpenSessionOptions) {
  yield* Agent.open(chat, options);
  const feed = yield* Database.load(chat.feed).pipe(Effect.orDie);
  const context = yield* Effect.context<Agent.Service | Database.Service>();
  const running = yield* Agent.running(chat);
  const handle: SessionHandle = {
    chat,
    feed,
    getContext: () => AiContext.boundObjects(feed),
    addContext: (refs) => bindObjects(feed, refs),
    submitPrompt: (prompt, { thread, ...options } = {}) =>
      Agent.sendEvent({
        content: prompt,
        target: { kind: 'session', session: chat, ...(thread ? { thread } : {}) },
        ...options,
      }).pipe(Effect.asVoid, Effect.provide(context)),
    running,
    waitForCompletion: () => Agent.waitForCompletion(chat).pipe(Effect.provide(context)),
    terminate: () => Agent.terminate(chat).pipe(Effect.provide(context)),
    subscribeEphemeral: (ephemeralOptions) =>
      Agent.subscribeEphemeral(chat, ephemeralOptions).pipe(Stream.provideContext(context)),
  };
  return handle;
});

// TODO(burdon): Agent identity?
export interface CreateSessionOptions {
  readonly skills?: Skill.Skill[];
  readonly context?: Ref.Ref<Obj.Unknown>[];
  readonly model?: DXN.DXN;
  readonly provider?: DXN.DXN;
  readonly systemPrompt?: string;
  /** Where the session's agent runs (see `Agent.OpenSessionOptions.location`). */
  readonly location?: Agent.AgentLocation;
  /** Who the session acts as and the grants it holds (see `Agent.OpenSessionOptions.authority`). */
  readonly authority?: Process.Authority;
  /** Steers the session's chat; its hook settings apply to the session's requests. */
  readonly instructions?: Instructions.Instructions;
}

/**
 * Creates a session on a fresh feed and chat, with `opts.skills` and `opts.context` bound to it.
 */
export const createSession: (
  opts?: CreateSessionOptions,
) => Effect.Effect<SessionHandle, never, Database.Service | Registry.Service | Agent.Service> = Effect.fn(
  'createSession',
)(function* (opts) {
  // By registry URI unless the skill is a space copy, so the registry stays the one pristine copy.
  const skills = (opts?.skills ?? []).map(Skill.makeRef);

  const feed = yield* Database.add(TrajectoryStore.makeFeed());
  const runtime = yield* Effect.context<Database.Service>();
  const binder = yield* EffectEx.acquireReleaseResource(() => new AiContext.Binder({ feed, runtime }));

  yield* Effect.promise(() =>
    binder.bind({
      skills,
      objects: opts?.context ?? [],
    }),
  );

  // The agent process runs on a chat, so the conversation gets one even when the caller only
  // wanted a bare session; the model is the chat's own, which is where the process reads it from.
  const chat = yield* Database.add(
    Agent.makeSession({
      feed: Ref.make(feed),
      ...(opts?.instructions ? { instructions: Ref.make(opts.instructions) } : {}),
      ...(opts?.model ? { session: { model: opts.model } } : {}),
    }),
  );
  return yield* bindSession(chat, {
    provider: opts?.provider,
    ...(opts?.location !== undefined ? { location: opts.location } : {}),
    ...(opts?.authority !== undefined ? { authority: opts.authority } : {}),
  });
}, Effect.scoped);

const sameWithheld = (left: Process.Authority, right: Process.Authority): boolean =>
  [...(left.withhold ?? [])].sort().join() === [...(right.withhold ?? [])].sort().join();

/** Whether two authorities name the same principal and grants; callers build them afresh, so identity says nothing. */
const sameAuthority = (left: Process.Authority | undefined, right: Process.Authority): boolean =>
  left !== undefined &&
  left.principal === right.principal &&
  sameWithheld(left, right) &&
  left.grants.length === right.grants.length &&
  left.grants.every((grant, index) => grant.id === right.grants[index]?.id);

/** Whether `live` is `opened` with grants added since, as `ProcessManager.grant` appends them. */
const extendsAuthority = (live: Process.Authority | undefined, opened: Process.Authority): boolean =>
  live !== undefined &&
  live.principal === opened.principal &&
  sameWithheld(live, opened) &&
  opened.grants.every((grant, index) => grant.id === live.grants[index]?.id);

/** What a new session is for. */
export type CreateOptions = {
  /** The object the session is linked to. */
  readonly about?: Obj.Unknown;
  readonly name?: string;
};

export interface Options {
  systemPrompt?: string;

  /**
   * Runs once, before the first event or `open`: where the host loads what sessions need. Not run when the layer is
   * built, which a host does at startup only to revive sessions.
   */
  onStart?: Effect.Effect<void>;

  /** Decides which sessions an event about an object goes to; {@link EventRouter.byObject} when absent. */
  router?: EventRouter.EventRouter;

  /**
   * Makes the session a `new` destination needs. The service links it to `about` and saves it when it is not saved yet,
   * so a host may answer with a chat it already shows for that object. A bare session when absent.
   */
  createSession?: (options: CreateOptions) => Effect.Effect<Agent.Session, never, Database.Service>;

  /**
   * Readies a session before its first turn of this run, and again for each object it is first asked about: the host's
   * context for `about`, and what a session needs to run. Must be safe to repeat.
   */
  prepareSession?: (session: Agent.Session, about?: Obj.Unknown) => Effect.Effect<void, never, Database.Service>;

  /** The open options (provider, location) of a session whose caller named none. */
  sessionOptions?: (session: Agent.Session) => Agent.OpenSessionOptions;

  /**
   * Produces each turn. Defaults to DXOS's own `AiSession`; substituting it swaps the engine while
   * the process keeps ownership of the queue, alarms, redelivery, delegation and hydration.
   */
  makeTurnProducer?: MakeTurnProducer;

  /**
   * Model for a chat that has not selected one (`Agent.session.model` unset).
   */
  defaultModel?: DXN.DXN;

  /**
   * Default provider used to resolve the model for sessions that don't specify one explicitly.
   */
  provider?: DXN.DXN;

  /**
   * If true, long-running tool calls are moved to the background and the agent is notified
   * asynchronously when they complete. Currently unstable — disabled by default.
   *
   * @default false
   */
  enableToolBackgrounding?: boolean;

  /**
   * When provided, sessions act as supervisors: the agent delegates outstanding work to sub-agent
   * child processes and folds their results back into the conversation. Absent — a plain agent.
   */
  delegationStrategy?: DelegationStrategy;

  /**
   * Process definitions a chat can name in `chat.session.process` to run on instead of
   * {@link SessionProcess}. Read per session, so a definition contributed after the layer was built
   * is still found.
   */
  processes?: () => readonly SessionProcessDefinition[];
  /** Keep each session's process resident between turns (see `SessionProcessOptions.resident`). */
  resident?: boolean;
  /** Light threads for processes spawned from now on (see `SessionProcessOptions.threading`). */
  threading?: () => ThreadingOptions | undefined;
  /** The opt-in extensions of processes spawned from now on (see `SessionProcessOptions.extensions`). */
  extensions?: () => ExtensionOptions | undefined;
  /** The MCP server a connection exposes (see `SessionProcessOptions.mcpEndpoint`). */
  mcpEndpoint?: McpEndpointOf;
  /** Lifecycle hooks the agent process can run (see `SessionProcessOptions.hooks`). */
  hooks?: () => readonly Hook.Definition[];
  /**
   * The authority a local session's process is spawned with when the open names none, such as a session another agent
   * delegated to: it runs on its own agent's permissions, never the caller's.
   */
  defaultAuthority?: (session: Agent.Session) => Effect.Effect<Process.Authority | undefined, never, Database.Service>;
}

/**
 * The `AgentService` layer.
 *
 * Requires {@link Process.ManagerService}, which runs a session locally or, for `location: 'edge'`,
 * on the remote runtime. A host without EDGE satisfies its remote half with
 * `RemoteProcessManager.layerNoop`, so an edge session fails at spawn rather than silently running
 * locally.
 */
export const layer = (opts?: Options): Layer.Layer<Agent.Service, never, Process.ManagerService> =>
  Layer.effect(
    Agent.Service,
    Effect.gen(function* () {
      const processManager = yield* Process.ManagerService;
      const serviceScope = yield* Effect.scope;
      const tabs = yield* ChatLock.announcements;
      // Spaces an edge session has been opened on this run. One remote runtime spans them all and
      // cannot enumerate them, so this is what `hydrate` has to walk.
      const remoteSpaces = new Set<SpaceId>();

      /**
       * Where a session's agent runs. `edge` needs the space, since one remote runtime spans them,
       * and a chat with no space cannot name where its agent would run.
       */
      const locationFor = (
        location: Agent.AgentLocation | undefined,
        spaceId: SpaceId | undefined,
      ): Process.Location => {
        if (location !== 'edge') {
          return { kind: 'local' };
        }
        if (!spaceId) {
          throw new Error('Agent requested on edge, but its conversation has no space.');
        }
        remoteSpaces.add(spaceId);
        return { kind: 'edge', space: spaceId };
      };

      // The agent's model, harness and steering instructions are bound to its process at spawn time, so
      // the cache tracks what each session was created with. A chat repointed at a different model,
      // harness or instructions ref tears down the old process and spawns a fresh one (see below).
      const sessionCache = new Map<
        string,
        {
          model: string | undefined;
          harness: string;
          provider: DXN.DXN | undefined;
          instructions: string | undefined;
          location: Agent.AgentLocation;
          process: string;
          authority: Process.Authority | undefined;
          handle: AgentHandle;
          session: SessionHandle;
        }
      >();

      // Serializes `getSession` per chat: discovery and spawn sit several suspensions before the
      // cache is written, so concurrent callers resolving the same conversation would each spawn a
      // process for it. Kept for the lifetime of the layer — one entry per chat, no bigger than the
      // session cache beside it.
      const sessionLocks = new Map<string, Semaphore.Semaphore>();
      const lockFor = (chatId: string): Semaphore.Semaphore => {
        const existing = sessionLocks.get(chatId);
        if (existing) {
          return existing;
        }
        const lock = Effect.runSync(Semaphore.make(1));
        sessionLocks.set(chatId, lock);
        return lock;
      };

      const makeExecutable = (provider?: DXN.DXN) =>
        SessionProcess({
          systemPrompt: opts?.systemPrompt,
          makeTurnProducer: opts?.makeTurnProducer,
          defaultModel: opts?.defaultModel,
          provider: provider ?? opts?.provider,
          enableToolBackgrounding: opts?.enableToolBackgrounding,
          delegationStrategy: opts?.delegationStrategy,
          resident: opts?.resident,
          threading: opts?.threading,
          extensions: opts?.extensions,
          mcpEndpoint: opts?.mcpEndpoint,
          hooks: opts?.hooks,
        });

      /**
       * The process a chat runs on: the one its session names, or ours. A name nothing contributed
       * (its plugin was removed) falls back to ours rather than leaving the chat unable to run.
       */
      const executableFor = (chat: Agent.Session, provider?: DXN.DXN): SessionProcessDefinition => {
        const key = chat.session?.process;
        if (key === undefined || key === SESSION_PROCESS_KEY) {
          return makeExecutable(provider);
        }
        const definition = opts?.processes?.().find((candidate) => candidate.key === key);
        if (!definition) {
          log.warn('agent process not contributed; running the default', { key });
          return makeExecutable(provider);
        }
        return definition;
      };

      const hydrateAgent = (agent: Process.Any, executable: SessionProcessDefinition) =>
        agent
          .hydrate(executable)
          .pipe(
            Effect.catchCause((cause) =>
              Effect.sync(() => log.warn('agent hydrate skipped', { pid: agent.pid, cause: Cause.pretty(cause) })),
            ),
          );

      /**
       * Revives the process of a chat another tab began to run, once that tab has stopped: the tab may have closed with
       * the work unfinished. A process that is live here goes on with it by itself (`Harness.takeOver`).
       */
      const takeOver = Effect.fnUntraced(function* (chatId: ChatLock.ChatId) {
        yield* ChatLock.whenFree(chatId);
        const live = (yield* processManager.processTree).some(
          (process) => process.environment.conversation === chatId && !Process.isTerminal(process.state),
        );
        if (live) {
          return;
        }
        const left = yield* processManager.handles({ key: SESSION_PROCESS_KEY });
        for (const agent of left.filter(({ environment }) => environment.conversation === chatId)) {
          yield* hydrateAgent(agent, makeExecutable());
        }
      });
      /** Stops the copy of a process here that a person stopped in another tab. */
      const stopTwin = Effect.fnUntraced(function* (chatId: ChatLock.ChatId, pid: string | undefined) {
        for (const [id, { handle }] of sessionCache) {
          if (handle.pid === pid) {
            sessionCache.delete(id);
          }
        }
        for (const agent of yield* processManager.handles({ key: SESSION_PROCESS_KEY })) {
          if (agent.environment.conversation === chatId && agent.pid === pid) {
            yield* agent.terminate();
          }
        }
      });
      let following = false;
      const followOtherTabs = Effect.gen(function* () {
        const waiting = new Set<ChatLock.ChatId>();
        while (true) {
          const { event, chat: chatId, pid } = yield* tabs.next;
          if (event === 'stop') {
            yield* stopTwin(chatId, pid).pipe(Effect.forkIn(serviceScope));
          } else if (!waiting.has(chatId)) {
            waiting.add(chatId);
            yield* takeOver(chatId).pipe(
              Effect.ensuring(Effect.sync(() => waiting.delete(chatId))),
              Effect.forkIn(serviceScope),
            );
          }
        }
      });

      const hydrateAgents = Effect.fnUntraced(function* () {
        if (!following) {
          following = true;
          yield* followOtherTabs.pipe(Effect.forkIn(serviceScope));
        }
        // Handles cached before shutdown are suspended and no longer registered with the manager.
        sessionCache.clear();

        // Contributed processes run only locally (see `getSession`), so only ours is looked for on edge.
        const contributed = (opts?.processes?.() ?? []).filter(({ key }) => key !== SESSION_PROCESS_KEY);
        const executable = makeExecutable();
        // Local, plus every space a session has already been opened on this run. A fresh client knows
        // no edge spaces yet and cannot enumerate them (one manager spans them all), but an edge agent
        // does not need the pre-warm: `getSession` reattaches to a process still running for its
        // chat, which is the path opening one takes.
        const agents = [
          ...(yield* processManager.handles({ key: SESSION_PROCESS_KEY })).map((agent) => ({ agent, executable })),
          ...(yield* Effect.forEach(contributed, (definition) =>
            processManager
              .handles({ key: definition.key })
              .pipe(Effect.map((agents) => agents.map((agent) => ({ agent, executable: definition })))),
          )).flat(),
          ...(yield* Effect.forEach([...remoteSpaces], (space) =>
            processManager.handles({ key: SESSION_PROCESS_KEY, location: { kind: 'edge', space } }),
          ))
            .flat()
            .map((agent) => ({ agent, executable })),
        ];
        log('agent hydrate', { count: agents.length });
        for (const { agent, executable } of agents) {
          yield* hydrateAgent(agent, executable);
        }
      });

      const defaultAuthorityFor = (
        chat: Agent.Session,
      ): Effect.Effect<Process.Authority | undefined, never, Database.Service> =>
        opts?.defaultAuthority ? opts.defaultAuthority(chat) : Effect.succeed(undefined);

      /**
       * Runs under the session's lock, which the caller holds.
       *
       * `reopen` is a verb acting on the options the session was last opened with: its authority may since have gained
       * grants, which it keeps, so it reuses a process whose authority extends the saved one rather than replacing it.
       */
      const acquireHandle = (
        chat: Agent.Session,
        options?: Agent.OpenSessionOptions,
        { reopen = false }: { readonly reopen?: boolean } = {},
      ): Effect.Effect<SessionHandle, never, Database.Service> =>
        Effect.gen(function* () {
          const provider = options?.provider ?? opts?.provider;
          // Read off the chat rather than passed in: the process is bound to the chat, so its
          // model and steering are whatever the chat points at when the process is spawned.
          const model = chat.session?.model;
          const harness = SessionConfig.harnessOf(chat.session);
          const instructions = chat.instructions?.uri;
          const location: Agent.AgentLocation = options?.location ?? 'local';
          const authority = options?.authority;
          const executable = executableFor(chat, provider);
          if (location === 'edge' && authority !== undefined) {
            // A remote spawn carries no authority and an EDGE snapshot returns none, so one asked for would be
            // dropped silently; refusing it keeps a session from running without the limits it was opened with.
            return yield* Effect.die(new Error('A session on EDGE cannot be opened with an authority yet.'));
          }
          if (location === 'edge' && executable.key !== SESSION_PROCESS_KEY) {
            // EDGE spawns by key from its own registry, which holds no process a plugin contributed.
            return yield* Effect.die(
              new Error(`Agent process ${executable.key} runs only locally, but the chat asked for edge.`),
            );
          }
          const cached = sessionCache.get(chat.id);
          if (cached) {
            // A grant extends a live process's authority after it was cached, so the check reads the live one. An EDGE
            // session is never opened with an authority, so the fallback serves only a process the tree has dropped.
            const cachedPid = cached.handle.pid;
            const liveAuthority =
              authority === undefined
                ? undefined
                : ((yield* processManager.processTree)
                    .find((process) => process.pid === cachedPid)
                    ?.authorities?.at(-1) ?? cached.authority);
            if (
              cached.model === model &&
              cached.harness === harness &&
              cached.provider === provider &&
              cached.instructions === instructions &&
              cached.location === location &&
              cached.process === executable.key &&
              // No authority asked for is no demand for a process without one, so it reuses any.
              (authority === undefined || (reopen ? extendsAuthority : sameAuthority)(liveAuthority, authority)) &&
              !Process.isTerminal(cached.handle.status.state)
            ) {
              return cached.session;
            }

            if (!Process.isTerminal(cached.handle.status.state)) {
              // Model, harness, provider, steering instructions, location or process changed (e.g. the user
              // toggled online/offline, or moved the chat to the cloud): terminate the
              // existing process so the conversation continues on a fresh process bound to the new
              // configuration. Conversation history is preserved via the feed, which the new
              // process replays.
              yield* cached.handle.terminate();
            }
            sessionCache.delete(chat.id);
          }

          const feed = yield* Database.load(chat.feed).pipe(Effect.orDie);
          const target = Obj.getURI(chat);
          const parsedEchoUri = EID.tryParse(target);
          const spaceId = parsedEchoUri ? EID.getSpaceId(parsedEchoUri) : undefined;
          const processLocation = locationFor(options?.location, spaceId);

          // Reuse a still-running process for this feed only when there was no cached session
          // (e.g. after the UI remounted). A process adopted this way re-reads the chat when it
          // hydrates, so it picks up a model selected while this client was away.
          const processes = yield* processManager.handles({
            target,
            key: executable.key,
            location: processLocation,
          });
          let activeProcess = processes.find((process) => !Process.isTerminal(process.status.state));
          if (activeProcess && authority !== undefined) {
            // A running process keeps the authority it was spawned with, so one asked for under another is never
            // adopted; one already running under the same authority is, so a remount does not cut its turn short.
            const activePid = activeProcess.pid;
            const listed = (yield* processManager.processTree).find((process) => process.pid === activePid);
            if (!(reopen ? extendsAuthority : sameAuthority)(listed?.authorities?.at(-1), authority)) {
              yield* activeProcess.terminate();
              activeProcess = undefined;
            }
          }

          const agent = yield* Agent.loadForSession(chat);
          // Only a fresh spawn takes the default: an adopted process keeps the authority it was spawned with.
          const spawnAuthority =
            authority ?? (!activeProcess && location === 'local' ? yield* defaultAuthorityFor(chat) : undefined);
          let handle: AgentHandle;
          if (activeProcess) {
            // `hydrate` returns the live handle; the listed one may be a dormant view whose
            // methods die with "Process not hydrated" (see ProcessManager's DormantHandle).
            handle = yield* activeProcess.hydrate(executable);
          } else {
            handle = yield* processManager.spawn(executable, {
              location: processLocation,
              name: 'Agent',
              target,
              ...(spawnAuthority !== undefined ? { authority: spawnAuthority } : {}),
              // Stamp the host marker so the harness control surface is discoverable by annotation
              // lookup (set once at spawn, immutable — the identity plane).
              annotations: Annotation.buildDictionary((dictionary) => {
                Annotation.setDictionary(dictionary, Process.HarnessHostAnnotation, true);
                Annotation.setDictionary(dictionary, Process.SessionAnnotation, target);
                if (agent !== undefined) {
                  Annotation.setDictionary(dictionary, Process.AgentAnnotation, Obj.getURI(agent));
                }
              }),
              environment: {
                ...(spaceId !== undefined ? { space: spaceId } : {}),
                conversation: Obj.getURI(feed),
              },
              traceMeta: {
                conversation: Ref.make(feed),
              },
            });
          }

          const releaseSession = () => {
            sessionCache.delete(chat.id);
          };
          // A process that finished its turn releases its host, so the NEXT prompt on this
          // session has nowhere to land — it is dropped as "input dropped (already finished)"
          // and the conversation silently stops accepting turns. Re-entering `getSession`
          // spawns a fresh process for the same feed (history is replayed from it), which is
          // the path an app already takes when it re-reads the session per prompt.
          const databaseContext = yield* Effect.context<Database.Service>();
          // A REMOTE handle's status is a snapshot the client polls, so a process that finished
          // moments ago still reads as running here — and the host then drops the prompt. What
          // the host actually knows is the manager's `list`. A local handle is the live process
          // itself, so its status is authoritative, and the local `list` reads every persisted
          // process record — a storage round trip per record before every prompt.
          const isFinished: Effect.Effect<boolean> = Effect.suspend(() =>
            Process.isTerminal(handle.status.state) || location !== 'edge'
              ? Effect.succeed(Process.isTerminal(handle.status.state))
              : processManager.handles({ target, key: executable.key, location: processLocation }).pipe(
                  Effect.map((live) => {
                    const current = live.find((process) => process.pid === handle.pid);
                    return current === undefined || Process.isTerminal(current.status.state);
                  }),
                  Effect.orElseSucceed(() => false),
                ),
          );
          // Releasing the cache first is what keeps this from recursing: `getSession` then
          // takes its spawn path and returns a NEW session whose process is live, so that
          // session's own `submitPrompt` submits directly.
          const resubmit = (prompt: Agent.Event['content'], submitOptions?: PromptOptions): Effect.Effect<void> =>
            Effect.sync(releaseSession).pipe(
              Effect.andThen(acquireHandle(chat, options).pipe(lockFor(chat.id).withPermits(1))),
              Effect.flatMap((next) => next.submitPrompt(prompt, submitOptions)),
              Effect.provide(databaseContext),
            );
          // A running turn ends its threads itself; those of a process that was idle, or gone, end here.
          const afterStop = Effect.gen(function* () {
            yield* tabs.announce({ event: 'stop', chat: ChatLock.idOf(feed), pid: handle.pid });
            const policy = { ...TrajectoryStore.DEFAULT_THREAD_POLICY, ...opts?.threading?.()?.policy };
            // Threads on EDGE are left to its next process, as what the last one wrote may not have reached this device.
            if (location !== 'edge') {
              yield* ChatLock.ifFree(ChatLock.idOf(feed), ({ sole }) =>
                sole ? TrajectoryStore.endAbandonedThreads(feed, { pending: [], policy }) : Effect.void,
              );
            }
          }).pipe(lockFor(chat.id).withPermits(1), Effect.provide(databaseContext));
          const session = makeSession(handle, chat, feed, releaseSession, afterStop, isFinished, resubmit);
          sessionCache.set(chat.id, {
            model,
            harness,
            provider,
            instructions,
            location,
            process: executable.key,
            authority: spawnAuthority,
            handle,
            session,
          });
          return session;
        });

      // A verb names only the session, so it acts under the options the session was last opened with: falling back
      // to the defaults would read as a reconfiguration and terminate the live process mid-turn. They hold for the model
      // the session had then, since the provider is the one that serves it.
      const openedWith = new Map<string, OpenedWith>();
      const optionsFor = (
        chat: Agent.Session,
        options: Agent.OpenSessionOptions | undefined,
        turn: boolean,
      ): OpenedWith | undefined => {
        const model = chat.session?.model;
        const opened = openedWith.get(chat.id);
        const defaults = opts?.sessionOptions?.(chat);
        if (opened === undefined && defaults === undefined && options === undefined) {
          return undefined;
        }
        const reuse =
          opened !== undefined && options === undefined && (defaults === undefined || opened.model === model);
        // A session moved since it was opened runs its next turn where it is now; until then its process is left alone.
        // Nothing else moves it: a new model changes the provider, not the location the open asked for.
        const moved =
          opened === undefined ||
          ((turn || options !== undefined) && defaults !== undefined && defaults.location !== opened.defaultLocation);
        return {
          model,
          options: {
            ...opened?.options,
            ...(reuse ? {} : defaults),
            location: moved ? defaults?.location : opened.options.location,
            ...definedOptions(options),
          },
          defaultLocation: moved ? defaults?.location : opened.defaultLocation,
        };
      };
      const handleFor = (
        chat: Agent.Session,
        options?: Agent.OpenSessionOptions,
        { turn = false }: { readonly turn?: boolean } = {},
      ): Effect.Effect<SessionHandle, never, Database.Service> =>
        // Resolved and saved under the lock too, so a verb that overlaps an open sees the options that open saves.
        Effect.suspend(() => {
          const resolved = optionsFor(chat, options, turn);
          // Saved only once the open succeeds, so a refused reopen leaves the session's verbs on the options that worked.
          return acquireHandle(chat, resolved?.options, { reopen: options === undefined }).pipe(
            Effect.tap(() =>
              Effect.sync(() => {
                if (resolved !== undefined) {
                  openedWith.set(chat.id, resolved);
                }
              }),
            ),
          );
        }).pipe(lockFor(chat.id).withPermits(1));

      // Another session runs under its own authority, so work handed to it would escape what the caller's withholds.
      const refuseRestricted = Verifier.refuseRestricted('Starting a turn in another session');

      let started = false;
      const starting = yield* Semaphore.make(1);
      // Only a success is kept, so an event after a failed start tries it again rather than running without it.
      const start = Effect.suspend(() =>
        started
          ? Effect.void
          : (opts?.onStart ?? Effect.void).pipe(
              Effect.andThen(
                Effect.sync(() => {
                  started = true;
                }),
              ),
            ),
      ).pipe(Effect.uninterruptible, starting.withPermits(1));

      const router = opts?.router ?? EventRouter.byObject;
      // Two events about one object would otherwise each find no session and create one.
      const routing = yield* Semaphore.make(1);

      const prepared = new Set<string>();
      const prepare = (chat: Agent.Session, about?: Obj.Unknown): Effect.Effect<void> =>
        Effect.suspend(() => {
          const key = `${chat.id}:${about?.id ?? ''}`;
          if (opts?.prepareSession === undefined || prepared.has(key)) {
            return Effect.void;
          }
          return withDatabaseOf(chat, opts.prepareSession(chat, about)).pipe(
            Effect.tap(() => Effect.sync(() => prepared.add(key))),
          );
        });

      /** Makes a session, links it to `about` and saves it, so its process and the next event find it. */
      const create = ({ about, name }: CreateOptions): Effect.Effect<Agent.Session, never, Database.Service> =>
        Effect.gen(function* () {
          const session = yield* (opts?.createSession ?? makeBareSession)({ about, name });
          // Linked first: the parent is what files the session under the object rather than in the space's chat list.
          if (about !== undefined) {
            Agent.linkCompanion({ session, subject: about });
          }
          if (Obj.getDatabase(session) === undefined) {
            yield* Database.add(session);
          }
          yield* Database.flush();
          return session;
        });

      /** The sessions an event reaches, each with the object it is asked about when it was found or made for one. */
      const receivers = (event: Agent.Event): Effect.Effect<readonly Receiver[]> => {
        const { target } = event;
        switch (target.kind) {
          case 'session':
            return Effect.succeed([{ session: target.session }]);
          case 'new': {
            const created = Effect.map(create(target), (session) => [{ session, about: target.about }]);
            return target.about === undefined ? withCallerDatabase(created) : withDatabaseOf(target.about, created);
          }
          case 'object':
            return withDatabaseOf(
              target.object,
              router.route({ ...event, target }).pipe(
                Effect.flatMap(
                  Effect.forEach((destination) =>
                    destination.kind === 'session'
                      ? Effect.succeed<Receiver>({
                          session: destination.session,
                          about: destination.about ?? Agent.getCompanionSubject(destination.session),
                        })
                      : Effect.map(create(destination), (session): Receiver => ({ session, about: destination.about })),
                  ),
                ),
              ),
            ).pipe(routing.withPermits(1));
        }
      };

      /** The live process of `session` when it is the caller's own: it queues the message behind the turn it is running. */
      const ownProcess = (session: Agent.Session): Effect.Effect<AgentHandle | undefined> =>
        Process.current.pipe(
          Effect.map((process) => {
            const own = Option.getOrUndefined(
              Annotation.getDictionary(process.params.annotations, Process.SessionAnnotation),
            );
            const live = sessionCache.get(session.id)?.handle;
            return live && !Process.isTerminal(live.status.state) && own === Obj.getURI(session) ? live : undefined;
          }),
          Effect.orElseSucceed(() => undefined),
        );

      const submit = ({ session, about }: Receiver, event: Agent.Event): Effect.Effect<void> =>
        Effect.gen(function* () {
          const thread = event.target.kind === 'session' ? event.target.thread : undefined;
          const own = yield* ownProcess(session);
          if (own !== undefined && thread === undefined && !event.sender && !event.annotations) {
            const { content } = event;
            return yield* own.rpc
              .enqueueMessage({ content: typeof content === 'string' ? [{ _tag: 'text', text: content }] : content })
              .pipe(Effect.orDie);
          }
          yield* refuseRestricted;
          yield* prepare(session, about);
          const handle = yield* withDatabaseOf(session, handleFor(session, undefined, { turn: true }));
          yield* handle.submitPrompt(event.content, {
            ...(event.sender ? { sender: event.sender } : {}),
            ...(thread ? { thread } : {}),
            ...(event.annotations ? { annotations: event.annotations } : {}),
          });
        });

      /** Work done for a session delegates as that session only, since the receiver is told who the work is from. */
      const refuseOtherCaller = (caller: Agent.Session): Effect.Effect<void> =>
        Process.current.pipe(
          Effect.map((process) =>
            Option.getOrUndefined(Annotation.getDictionary(process.params.annotations, Process.SessionAnnotation)),
          ),
          Effect.orElseSucceed(() => undefined),
          Effect.flatMap((own) => {
            const ownId = own === undefined ? undefined : entityIdOf(own);
            // An invocation may name its conversation by feed.
            return own === undefined || ownId === caller.id || ownId === entityIdOf(caller.feed.uri)
              ? Effect.void
              : Effect.die(new Error('A session delegates work of its own only.'));
          }),
        );

      const sessions = verbsFromHandles(handleFor);

      return {
        ...sessions,
        sendEvent: (event, { wait = false } = {}) =>
          Effect.gen(function* () {
            // Refused before anything is created for it; only the caller's own session may still be reached.
            if (event.target.kind !== 'session') {
              yield* refuseRestricted;
            }
            yield* start;
            const targets = yield* receivers(event);
            // The event queues behind the caller's turn, which cannot end while the caller waits for it.
            if (wait && (yield* Effect.forEach(targets, ({ session }) => ownProcess(session))).some(Boolean)) {
              return yield* Effect.die(new Error('A session cannot wait for an event it sends to itself.'));
            }
            yield* Effect.forEach(targets, (target) => submit(target, event), { discard: true });
            if (wait) {
              yield* Effect.forEach(targets, ({ session }) => sessions.waitForCompletion(session), {
                concurrency: 'unbounded',
                discard: true,
              });
            }
            return { sessions: targets.map(({ session }) => session) };
          }),
        open: (chat, options) =>
          refuseRestricted.pipe(
            Effect.andThen(start),
            Effect.andThen(prepare(chat)),
            Effect.andThen(sessions.open(chat, options)),
          ),
        hydrate: hydrateAgents,
        delegate: (caller, request) =>
          Effect.gen(function* () {
            const { target } = request;
            if (target.kind === 'thread') {
              return yield* Effect.die(new Error('Agent.delegate to a thread is not implemented.'));
            }
            yield* refuseOtherCaller(caller);
            yield* refuseRestricted;
            yield* start;
            // An agent's primary session takes the work as a turn from the caller's agent, on its own permissions.
            const plan: DelegationPlan & { readonly sender?: Agent.PromptSender } =
              target.kind === 'agent'
                ? yield* prepareAgentDelegation(
                    caller,
                    yield* Database.resolve(target.agent, Agent.Agent).pipe(Effect.orDie),
                    request,
                  )
                : yield* prepareSessionDelegation(caller, request, target.session);
            yield* prepare(plan.receiver);
            const handle = yield* handleFor(plan.receiver, undefined, { turn: true });
            yield* handle.submitPrompt(plan.prompt, plan.sender ? { sender: plan.sender } : undefined);
            return { session: Obj.getURI(plan.receiver) };
          }).pipe(Effect.scoped, (delegated) => withDatabaseOf(caller, delegated)),
      } satisfies Agent.ServiceApi;
    }),
  );

/** What a session was last opened with. */
type OpenedWith = {
  readonly model: string | undefined;
  readonly options: Agent.OpenSessionOptions;
  /** Where the host said the session runs, to tell a move from a location the open named itself. */
  readonly defaultLocation: Agent.AgentLocation | undefined;
};

const entityIdOf = (uri: string): string | undefined => {
  const parsed = EID.tryParse(uri);
  return parsed && EID.getEntityId(parsed);
};

/** A session an event reaches, and the object it is asked about when it was found or made for one. */
type Receiver = { readonly session: Agent.Session; readonly about?: Obj.Unknown };

/** A session with no default skills or context: what a host that injects no `createSession` gets. */
const makeBareSession = ({ name }: CreateOptions): Effect.Effect<Agent.Session, never, Database.Service> =>
  Effect.map(Database.add(TrajectoryStore.makeFeed()), (feed) =>
    Agent.makeSession({ feed: Ref.make(feed), ...(name !== undefined ? { name } : {}) }),
  );

/** `options` without the members set to `undefined`, which would hide the defaults they are laid over. */
const definedOptions = ({
  provider,
  systemPrompt,
  location,
  authority,
}: Agent.OpenSessionOptions = {}): Agent.OpenSessionOptions => ({
  ...(provider !== undefined ? { provider } : {}),
  ...(systemPrompt !== undefined ? { systemPrompt } : {}),
  ...(location !== undefined ? { location } : {}),
  ...(authority !== undefined ? { authority } : {}),
});

/** Binds context objects to the conversation on `feed`. */
const bindObjects = (feed: Feed.Feed, objects: Ref.Ref<Obj.Unknown>[]): Effect.Effect<void, never, Database.Service> =>
  Effect.gen(function* () {
    const runtime = yield* Effect.context<Database.Service>();
    const binder = yield* EffectEx.acquireReleaseResource(() => new AiContext.Binder({ feed, runtime }));
    yield* Effect.promise(() => binder.bind({ skills: [], objects }));
  }).pipe(Effect.scoped);

/** The verbs that act on one live session, over the handle `handleFor` returns. */
const verbsFromHandles = (
  handleFor: (
    chat: Agent.Session,
    options?: Agent.OpenSessionOptions,
  ) => Effect.Effect<SessionHandle, never, Database.Service>,
): Omit<Agent.ServiceApi, 'sendEvent' | 'delegate' | 'hydrate'> => ({
  open: (chat, options) => withDatabaseOf(chat, Effect.asVoid(handleFor(chat, options))),
  running: (chat) =>
    withDatabaseOf(
      chat,
      Effect.map(handleFor(chat), (handle) => handle.running),
    ),
  waitForCompletion: (chat) =>
    withDatabaseOf(
      chat,
      Effect.flatMap(handleFor(chat), (handle) => handle.waitForCompletion()),
    ),
  terminate: (chat) =>
    withDatabaseOf(
      chat,
      Effect.flatMap(handleFor(chat), (handle) => handle.terminate()),
    ),
  subscribeEphemeral: (chat, options) =>
    Stream.unwrap(
      withDatabaseOf(
        chat,
        Effect.map(handleFor(chat), (handle) => handle.subscribeEphemeral(options)),
      ),
    ),
});

/**
 * An {@link Agent.ServiceApi} for tests, whose verbs act on the handle `handleFor` returns: it reaches named sessions
 * only, and routes and delegates nothing.
 */
export const serviceFromHandles = (
  handleFor: (
    chat: Agent.Session,
    options?: Agent.OpenSessionOptions,
  ) => Effect.Effect<SessionHandle, never, Database.Service>,
): Agent.ServiceApi => {
  const verbs = verbsFromHandles(handleFor);
  return {
    ...verbs,
    sendEvent: Effect.fnUntraced(function* ({ content, target, sender, annotations }, { wait = false } = {}) {
      if (target.kind !== 'session') {
        return yield* Effect.die(new Error(`Agent.sendEvent to a target of kind ${target.kind} is not implemented.`));
      }
      const { session, thread } = target;
      const handle = yield* withDatabaseOf(session, handleFor(session));
      yield* handle.submitPrompt(content, {
        ...(sender ? { sender } : {}),
        ...(thread ? { thread } : {}),
        ...(annotations ? { annotations } : {}),
      });
      if (wait) {
        yield* verbs.waitForCompletion(session);
      }
      return { sessions: [session] };
    }),
    delegate: () => Effect.die(new Error('Agent.delegate is not implemented.')),
    hydrate: () => Effect.void,
  };
};

/** Runs `effect` against the database `object` lives in. */
const withDatabaseOf = <A, E>(
  object: Obj.Unknown,
  effect: Effect.Effect<A, E, Database.Service>,
): Effect.Effect<A, E> =>
  Effect.suspend(() => {
    const database = Obj.getDatabase(object);
    return database === undefined
      ? Effect.die(new Error(`${Obj.getTypename(object) ?? 'The object'} is not in a database.`))
      : effect.pipe(Effect.provide(Database.layer(database)));
  });

/** Runs `effect` against the calling effect's own database, for a session about no object that would name one. */
const withCallerDatabase = <A, E>(effect: Effect.Effect<A, E, Database.Service>): Effect.Effect<A, E> =>
  Effect.flatMap(
    Effect.serviceOption(Database.Service),
    Option.match({
      onNone: () => Effect.die(new Error('A new session about no object needs a caller with a database.')),
      onSome: (database) => Effect.provideService(effect, Database.Service, database),
    }),
  );

const makeSession = (
  process: AgentHandle,
  chat: Agent.Session,
  feed: Feed.Feed,
  releaseSession: () => void,
  afterStop: Effect.Effect<void>,
  isFinished: Effect.Effect<boolean>,
  resubmit: (prompt: Agent.Event['content'], options?: PromptOptions) => Effect.Effect<void>,
): SessionHandle => ({
  chat,
  feed,
  getContext: () => AiContext.boundObjects(feed),
  addContext: (context) => bindObjects(feed, context),
  // Suspended so the state is read per call: a session outlives the process that served its last
  // turn, and submitting to a finished one drops the prompt.
  submitPrompt: (prompt: Agent.Event['content'], options?: PromptOptions) =>
    Effect.flatMap(isFinished, (finished) =>
      finished
        ? resubmit(prompt, options)
        : process
            .submitInput(
              options?.sender || options?.thread || options?.annotations
                ? {
                    prompt,
                    ...(options.sender ? { sender: options.sender } : {}),
                    ...(options.thread ? { thread: options.thread } : {}),
                    ...(options.annotations ? { properties: { ...options.annotations } } : {}),
                  }
                : prompt,
            )
            .pipe(
              // A process that finishes while the input is persisted skips its handler, dropping the prompt;
              // once the handler starts the process cannot finish before it, so terminal here means dropped.
              Effect.andThen(() =>
                Process.isTerminal(process.status.state) ? resubmit(prompt, options) : Effect.void,
              ),
            ),
    ),
  // Derived from the process's status atom, written on the app-wide registry the UI reads.
  running: Atom.make(
    (get) =>
      get(process.statusAtom).state === Process.State.RUNNING ||
      get(process.statusAtom).state === Process.State.HYBERNATING,
  ),
  // Settle when the turn's reply is complete; do NOT block on background sub-agents
  // (a supervisor delegates work that runs after the turn and reports back out of band).
  waitForCompletion: () => process.runUntilSettled(),
  // The stopped turn's queue entry is NOT discarded here: `terminate` blocks while a tool holds the
  // turn open, so anything it did afterwards would land after the reader's next prompt. The next
  // process to spawn on this feed discards what it inherits instead (see `onSpawn` in agent-process).
  terminate: () => process.terminate().pipe(Effect.andThen(afterStop), Effect.andThen(Effect.sync(releaseSession))),
  subscribeEphemeral: (options) => process.subscribeEphemeral(options),
});
