//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import * as Registry from 'effect/reactivity/AtomRegistry';
import type * as Rpc from 'effect/rpc/Rpc';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import type * as Capabilities from '@dxos/app-framework/Capabilities';
import { handOffWorkingSet, makeProcessSnapshot } from '@dxos/compute-runtime';
import { ProcessProtocolCodec, RemoteProcessHandle } from '@dxos/compute-runtime/remote-process';
import * as Agent from '@dxos/compute/Agent';
import type * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Annotation, Database, Obj } from '@dxos/echo';
import * as HostProcessManager from '@dxos/edge-compute/host-process-manager';
import * as EffectEx from '@dxos/effect/EffectEx';
import { BaseError } from '@dxos/errors';
import { type SpaceId, URI } from '@dxos/keys';
import { ErrorCodec, type PluginProtocol } from '@dxos/protocols';
import { ContentBlock } from '@dxos/types';

//
// The bundle's `Agent.Service` and the `Process.ManagerService` beside it. Every session verb is served by the EDGE
// process that hosts the invocation's session (`PluginProtocol.AgentService`), and process control by EDGE's process
// manager (EDGE spec D-24, D-26); the bundle only encodes the verb (spec `org.dxos.edge.agent-service-bridge`).
//

export class AgentSessionError extends BaseError.extend('AgentSessionError', 'The agent session failed') {}

const encodeBlock = Schema.encodeUnknownEffect(Schema.toCodecJson(ContentBlock.Any));
const decodeThread = Schema.decodeUnknownSync(Trajectory.ThreadId);

/** What the invocation's session is reached through. */
export type Options = {
  readonly session: PluginProtocol.AgentService;
  /** EDGE's process manager in the invocation's space; without it what drives processes dies. */
  readonly processes: Capabilities.HostServiceProxy | undefined;
  readonly spaceId: SpaceId;
  readonly database: Context.Context<Database.Service>;
  /** Brings the invocation's documents up to date with what the session's host wrote (as after a nested call). */
  readonly refreshWorkingSet?: () => Promise<void>;
};

/** Calls the verbs of `session`, handing the working set over around those that exchange ECHO state. */
const makeCaller = ({
  session,
  database,
  refreshWorkingSet,
}: Pick<Options, 'session' | 'database' | 'refreshWorkingSet'>) => {
  const { db } = Context.get(database, Database.Service);

  /** Runs a verb on the session target; a failure keeps `NoCurrentSessionError`'s type and dies otherwise. */
  const call = <Verb extends PluginProtocol.AgentSessionVerb>(
    verb: Verb,
    args: PluginProtocol.AgentVerbs[Verb]['args'],
  ): Effect.Effect<PluginProtocol.AgentVerbs[Verb]['result'], Agent.NoCurrentSessionError> =>
    Effect.tryPromise({
      try: () =>
        HANDOFF_VERBS.has(verb)
          ? handOffWorkingSet(db, refreshWorkingSet, () => session[verb](...args))
          : session[verb](...args),
      catch: (cause) => new AgentSessionError({ cause, context: { verb } }),
    }).pipe(
      Effect.orDie,
      Effect.flatMap((result) => (result.ok ? Effect.succeed(result.value) : Effect.fail(toError(result.error)))),
      Effect.catchIf(
        (error): error is AgentSessionError => !(error instanceof Agent.NoCurrentSessionError),
        Effect.die,
      ),
    );

  /** {@link call} for a verb that cannot fail on the session's own terms. */
  const run = <Verb extends PluginProtocol.AgentSessionVerb>(
    verb: Verb,
    args: PluginProtocol.AgentVerbs[Verb]['args'],
  ) => call(verb, args).pipe(Effect.orDie);

  /** Runs `effect` with the working set handed over around it, as a verb that exchanges ECHO state does. */
  const handOff = <A, E>(effect: Effect.Effect<A, E>): Effect.Effect<A, E> =>
    Effect.flatMap(
      Effect.promise(() => handOffWorkingSet(db, refreshWorkingSet, () => EffectEx.runPromise(Effect.exit(effect)))),
      (exit) => exit,
    );

  return { call, run, handOff };
};

/** Content blocks in their JSON form, one by one: the wire carries an array of them. */
const encodeContent = (blocks: readonly ContentBlock.Any[]) =>
  Effect.forEach(blocks, (block) => encodeBlock(block)).pipe(Effect.orDie);

const sessionUri = (target: Agent.Session): string => Obj.getURI(target);

/** The `Agent.Service` an operation in a plugin bundle gets: it reaches the sessions its caller names. */
export const make = (options: Options): Agent.ServiceApi => {
  const { processes, spaceId } = options;
  const { call, run } = makeCaller(options);
  const registry = Registry.make();
  // A host that serves no process manager answers every control verb with a defect.
  const control = HostProcessManager.makeControl(processes ?? {});
  const waitForCompletion = (target: Agent.Session) =>
    run('waitForCompletion', [sessionUri(target)]).pipe(Effect.asVoid);

  return {
    open: (target, options) =>
      // EDGE opens a session's process as the session was created; it would drop these silently.
      options?.provider !== undefined ||
      options?.systemPrompt !== undefined ||
      options?.location !== undefined ||
      options?.authority !== undefined
        ? Effect.die(
            new Error('Agent.open with provider, systemPrompt, location or authority is not supported on EDGE.'),
          )
        : run('open', [sessionUri(target)]),

    // The session's processes are EDGE's: there is nothing a bundle hydrates.
    hydrate: () => Effect.void,

    sendEvent: Effect.fnUntraced(function* ({ content, target, sender, annotations }, { wait = false } = {}) {
      if (target.kind !== 'session') {
        // Which session works on an object is the app's to decide, and EDGE has no verb that asks it.
        return yield* Effect.die(new Error('A plugin bundle on EDGE sends an event to a session it names only.'));
      }
      yield* run('submitPrompt', [
        sessionUri(target.session),
        typeof content === 'string' ? content : yield* encodeContent(content),
        {
          ...(sender !== undefined ? { sender } : {}),
          ...(target.thread !== undefined ? { thread: target.thread } : {}),
          ...(annotations !== undefined ? { annotations: { ...annotations } } : {}),
        },
      ]);
      if (wait) {
        yield* waitForCompletion(target.session);
      }
      return { sessions: [target.session] };
    }),

    // A snapshot: a live atom would hold an RPC open past the invocation, which pins it (DX-1138).
    running: (target) => run('running', [sessionUri(target)]).pipe(Effect.map((running) => Atom.make(running))),

    waitForCompletion,

    terminate: (target) => run('terminate', [sessionUri(target)]).pipe(Effect.asVoid),

    // Read through the session's own process handle, as a client reads an EDGE session's trace.
    subscribeEphemeral: (target, options) =>
      Stream.unwrap(
        run('sessionProcess', [sessionUri(target)]).pipe(
          Effect.map((info) =>
            info === null
              ? Stream.empty
              : RemoteProcessHandle.RemoteProcessHandle.makeSync({
                  info: ProcessProtocolCodec.decodeSnapshot(info),
                  control,
                  spaceId,
                  registry,
                }).subscribeEphemeral(options),
          ),
        ),
      ),

    delegate: Effect.fnUntraced(function* (caller, { target, message, task, purpose }) {
      // EDGE delegates for the session it serves the call to, whose permissions the work then runs under.
      const current = yield* call('currentSession', []).pipe(Effect.orDie);
      if (current !== sessionUri(caller)) {
        return yield* Effect.die(new Error('A plugin bundle on EDGE delegates for its own session only.'));
      }
      const encoded = message === undefined ? undefined : yield* encodeContent(message);
      const result = yield* run('delegate', [
        {
          target:
            target.kind === 'thread'
              ? { kind: 'thread' }
              : target.kind === 'session'
                ? { kind: 'session', ...(target.session !== undefined ? { session: String(target.session) } : {}) }
                : { kind: 'agent', agent: String(target.agent) },
          ...(encoded !== undefined ? { message: encoded } : {}),
          ...(task !== undefined ? { task: String(task.uri) } : {}),
          ...(purpose !== undefined ? { purpose } : {}),
        },
      ]);
      return {
        ...(result.thread !== undefined ? { thread: decodeThread(result.thread) } : {}),
        ...(result.session !== undefined ? { session: URI.make(result.session) } : {}),
      };
    }),
  };
};

/**
 * The `Process.ManagerService` an operation in a plugin bundle gets beside {@link make}. The bundle runs no process, so
 * {@link Process.Manager.current} is the invocation as EDGE names it, by its session, agent and thread; every other
 * member acts on EDGE's processes in the invocation's space.
 */
export const makeProcessManager = ({ pid, ...options }: Options & { readonly pid: string }): Process.Manager => {
  const { processes, spaceId } = options;
  const { call, run, handOff } = makeCaller(options);
  const base = HostProcessManager.make(processes ?? {}, Registry.make());
  const location = { kind: 'edge', space: spaceId } as const;

  const caller = Effect.gen(function* () {
    const session = yield* call('currentSession', []).pipe(
      Effect.map((uri): string | null => uri),
      Effect.catchTag('NoCurrentSessionError', () => Effect.succeed(null)),
    );
    const agent = yield* run('currentAgent', []);
    const thread = yield* run('currentThread', []);
    return { session, agent, thread };
  });

  const current = Effect.map(caller, ({ session, agent, thread }) =>
    makeProcessSnapshot({
      pid: Process.ID.make(pid),
      parentPid: null,
      key: 'org.dxos.edge.invocation',
      params: {
        name: null,
        annotations: Annotation.buildDictionary((dictionary) => {
          if (session !== null) {
            Annotation.setDictionary(dictionary, Process.SessionAnnotation, URI.make(session));
          }
          if (agent !== null) {
            Annotation.setDictionary(dictionary, Process.AgentAnnotation, URI.make(agent));
          }
          if (thread !== null) {
            Annotation.setDictionary(dictionary, Process.ThreadAnnotation, decodeThread(thread));
          }
        }),
      },
      environment: { space: spaceId },
      state: Process.State.RUNNING,
      error: null,
      startedAt: 0,
      completedAt: Option.none(),
      metrics: { wallTime: 0, inputCount: 0, outputCount: 0 },
    }),
  );

  /** A child works for its caller's session, agent and thread, over what the spawn names; the local manager's rule. */
  const inherit = (annotations: Annotation.Dictionary | undefined): Effect.Effect<Annotation.Dictionary> =>
    Effect.map(current, ({ params }) =>
      Annotation.buildDictionary((dictionary) => {
        Object.assign(dictionary, params.annotations, annotations);
        // EDGE finds a session's processes by their target.
        const session = Annotation.getDictionary(dictionary, Process.SessionAnnotation);
        if (Option.isSome(session)) {
          Annotation.setDictionary(dictionary, Process.TargetAnnotation, session.value);
        }
      }),
    );

  return {
    ...base,
    current,
    list: (filter) => base.list({ space: spaceId, ...filter }),
    handles: (listOptions) => base.handles({ location, ...listOptions }),
    attach: (target, attachOptions) => base.attach(target, { location, ...attachOptions }),
    spawn: <I, O, Rpcs extends Rpc.Any = never>(
      definition: Operation.Durable<I, O, any, Rpcs> | Operation.ScriptDefinition<I, O>,
      spawnOptions: Process.SpawnOptions & Process.LocationOptions = {},
    ): Effect.Effect<Process.Process<I, O, Rpcs>> =>
      spawnOptions.location !== undefined
        ? base.spawn(definition, spawnOptions)
        : inherit(spawnOptions.annotations).pipe(
            Effect.flatMap((annotations) =>
              handOff(base.spawn(definition, { ...spawnOptions, annotations, location })),
            ),
          ),
  };
};

/** A failure the target reports: the session's own error by its name, anything else as EDGE raised it. */
const toError = (failure: PluginProtocol.Failure): Agent.NoCurrentSessionError | AgentSessionError =>
  failure.name === 'NoCurrentSessionError'
    ? new Agent.NoCurrentSessionError()
    : new AgentSessionError({
        message: failure.message,
        ...(failure.encoded !== undefined ? { cause: ErrorCodec.decode(failure.encoded) } : {}),
      });

/**
 * The verbs that exchange ECHO state with the host: they send refs or content it reads, or answer URIs the bundle
 * resolves. Each hands the working set over around the call, as a nested call does; the rest skip that round trip.
 */
const HANDOFF_VERBS: ReadonlySet<PluginProtocol.AgentSessionVerb> = new Set<PluginProtocol.AgentSessionVerb>([
  'open',
  'submitPrompt',
  'currentSession',
  'currentAgent',
  'delegate',
]);
