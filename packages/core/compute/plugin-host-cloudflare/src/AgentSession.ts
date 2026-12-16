//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as DateTime from 'effect/DateTime';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import * as Registry from 'effect/reactivity/AtomRegistry';
import type * as Rpc from 'effect/rpc/Rpc';
import * as RpcClient from 'effect/rpc/RpcClient';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import type * as Capabilities from '@dxos/app-framework/Capabilities';
import { handOffWorkingSet } from '@dxos/compute-runtime';
import { ProcessProtocolCodec, RemoteProcessHandle } from '@dxos/compute-runtime/remote-process';
import * as Agent from '@dxos/compute/Agent';
import type * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Annotation, Database, Feed, Obj, Ref, Type } from '@dxos/echo';
import * as HostProcessManager from '@dxos/edge-compute/host-process-manager';
import * as EffectEx from '@dxos/effect/EffectEx';
import { BaseError } from '@dxos/errors';
import { type SpaceId, URI } from '@dxos/keys';
import { ErrorCodec, type PluginProtocol } from '@dxos/protocols';
import { ContentBlock } from '@dxos/types';

//
// The bundle's `Agent.Service`: every session verb is served by the EDGE process that hosts the invocation's session
// (`PluginProtocol.AgentService`), and process control by EDGE's process manager (EDGE spec D-24, D-26); the bundle
// only encodes the verb and resolves what it answers in its own space database (spec
// `org.dxos.edge.agent-service-bridge`).
//

export class AgentSessionError extends BaseError.extend('AgentSessionError', 'The agent session failed') {}

const encodeBlock = Schema.encodeUnknownEffect(Schema.toCodecJson(ContentBlock.Any));
const decodeThread = Schema.decodeUnknownSync(Trajectory.ThreadId);

/**
 * The `Agent.Service` an operation in a plugin bundle gets for the session EDGE names. URIs it receives resolve in the
 * invocation's space database, which `database` provides.
 */
export const make = ({
  session,
  processes,
  spaceId,
  database,
  refreshWorkingSet,
}: {
  session: PluginProtocol.AgentService;
  /** EDGE's process manager in the invocation's space; without it the verbs that drive processes die. */
  processes: Capabilities.HostServiceProxy | undefined;
  spaceId: SpaceId;
  database: Context.Context<Database.Service>;
  /** Brings the invocation's documents up to date with what the session's host wrote (as after a nested call). */
  refreshWorkingSet?: () => Promise<void>;
}): Agent.ServiceApi => {
  const registry = Registry.make();
  // A host that serves no process manager answers every control verb with a defect.
  const control = HostProcessManager.makeControl(processes ?? {});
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

  /**
   * The live process of the caller's session, which serves its control RPCs (`Agent.SessionControlRpcs`): what
   * `enqueueMessage` and `setAlarm` reach through the process manager's `rpc` (EDGE spec D-26).
   */
  const sessionControl = <A>(
    use: (client: RpcClient.RpcClient<Agent.SessionControlRpc>) => Effect.Effect<A>,
  ): Effect.Effect<A, Agent.NoCurrentSessionError> =>
    call('currentSession', []).pipe(
      Effect.flatMap((uri) => run('sessionProcess', [uri])),
      Effect.flatMap((info) =>
        info === null
          ? Effect.fail(new Agent.NoCurrentSessionError())
          : control
              .makeRpcClient({ spaceId, pid: Process.ID.make(info.pid), group: Agent.SessionControlRpcs })
              .pipe(Effect.flatMap(use), Effect.scoped),
      ),
    );

  /**
   * The annotations a spawn carries for the caller, as `Agent.spawn` stamps them locally: the process works for the
   * caller's session, its agent and thread, over what the caller passed.
   */
  const stampSpawn = (options: Agent.SpawnOptions | undefined): Effect.Effect<Annotation.Dictionary> =>
    Effect.gen(function* () {
      const session =
        options?.session !== undefined
          ? String(options.session)
          : yield* call('currentSession', []).pipe(
              Effect.map((uri): string | undefined => uri),
              Effect.catchTag('NoCurrentSessionError', () => Effect.succeed(undefined)),
            );
      const agent = yield* run('currentAgent', []);
      const thread = options?.thread ?? (yield* run('currentThread', []));
      return Annotation.buildDictionary((dictionary) => {
        Object.assign(dictionary, spawnAnnotations(options));
        if (session !== undefined) {
          Annotation.setDictionary(dictionary, Process.TargetAnnotation, URI.make(session));
          Annotation.setDictionary(dictionary, Process.SessionAnnotation, URI.make(session));
          if (agent !== null) {
            Annotation.setDictionary(dictionary, Process.AgentAnnotation, URI.make(agent));
          }
        }
        if (thread !== null) {
          Annotation.setDictionary(dictionary, Process.ThreadAnnotation, decodeThread(thread));
        }
      });
    });

  /**
   * Loads what a verb named. An object that is missing dies: the host just named it. One of another type is not the
   * session the verb asked for, as when a brain wake names its feed rather than a session.
   */
  const resolveAs = <S extends Type.AnyObj>(
    uri: string,
    schema: S,
  ): Effect.Effect<Type.InstanceType<S>, Agent.NoCurrentSessionError> =>
    Database.resolve(URI.make(uri)).pipe(
      Effect.provide(database),
      Effect.orDie,
      Effect.flatMap((object) =>
        Obj.instanceOf(schema, object) ? Effect.succeed(object) : Effect.fail(new Agent.NoCurrentSessionError()),
      ),
    );

  const sessionUri = (target: Agent.Session): string => Obj.getURI(target);

  /** Content blocks in their JSON form, one by one: the wire carries an array of them. */
  const content = (blocks: readonly ContentBlock.Any[]) =>
    Effect.forEach(blocks, (block) => encodeBlock(block)).pipe(Effect.orDie);

  return {
    open: (target, options) =>
      // EDGE opens a session's process as the session was created; it would drop these silently.
      options?.provider !== undefined || options?.systemPrompt !== undefined || options?.location !== undefined
        ? Effect.die(new Error('Agent.open with provider, systemPrompt or location is not supported on EDGE.'))
        : run('open', [sessionUri(target)]),

    // The session's processes are EDGE's: there is nothing a bundle hydrates.
    hydrate: () => Effect.void,

    getContext: (target) =>
      run('getContext', [sessionUri(target)]).pipe(Effect.map((uris) => uris.map((uri) => Ref.fromURI(URI.make(uri))))),

    addContext: (target, context) =>
      run('addContext', [sessionUri(target), context.map((ref) => String(ref.uri))]).pipe(Effect.asVoid),

    submitPrompt: Effect.fnUntraced(function* (target, prompt, options) {
      const encoded = typeof prompt === 'string' ? prompt : yield* content(prompt);
      yield* run('submitPrompt', [
        sessionUri(target),
        encoded,
        {
          ...(options?.sender !== undefined ? { sender: options.sender } : {}),
          ...(options?.thread !== undefined ? { thread: options.thread } : {}),
          ...(options?.annotations !== undefined ? { annotations: { ...options.annotations } } : {}),
        },
      ]);
    }),

    // A snapshot: a live atom would hold an RPC open past the invocation, which pins it (DX-1138).
    running: (target) => run('running', [sessionUri(target)]).pipe(Effect.map((running) => Atom.make(running))),

    waitForCompletion: (target) => run('waitForCompletion', [sessionUri(target)]).pipe(Effect.asVoid),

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

    currentSession: call('currentSession', []).pipe(Effect.flatMap((uri) => resolveAs(uri, Agent.Session))),

    currentFeed: call('currentFeed', []).pipe(Effect.flatMap((uri) => resolveAs(uri, Feed.Feed))),

    currentAgent: run('currentAgent', []).pipe(
      Effect.flatMap((uri) =>
        uri === null ? Effect.succeed(Option.none()) : resolveAs(uri, Agent.Agent).pipe(Effect.option),
      ),
    ),

    currentThread: run('currentThread', []).pipe(
      Effect.map((thread) => (thread === null ? Option.none() : Option.some(decodeThread(thread)))),
    ),

    enqueueMessage: ({ content: blocks }) =>
      handOff(sessionControl((client) => client.enqueueMessage({ content: [...blocks] }).pipe(Effect.orDie))),

    setAlarm: ({ at, message }) =>
      sessionControl((client) => client.setAlarm({ at: DateTime.toUtc(at), message }).pipe(Effect.orDie)),

    listSessions: (options) =>
      run('listSessions', [options?.agent !== undefined ? { agent: String(options.agent) } : {}]).pipe(
        Effect.map((uris) => uris.map((uri) => URI.make(uri))),
      ),

    listAgents: () => run('listAgents', []).pipe(Effect.map((uris) => uris.map((uri) => URI.make(uri)))),

    spawn: <I, O, Rpcs extends Rpc.Any = never>(
      definition: Operation.Durable<I, O, any, Rpcs>,
      options?: Agent.SpawnOptions,
    ): Effect.Effect<Process.Process<I, O, Rpcs>> =>
      // EDGE spawns into the invocation's space, as a top-level process: the parent is the caller's session.
      stampSpawn(options).pipe(
        Effect.flatMap((annotations) =>
          handOff(
            control.spawn({
              spaceId,
              key: definition.key,
              ...(options?.name !== undefined ? { name: options.name } : {}),
              ...(options?.environment?.conversation !== undefined
                ? { environment: { conversation: options.environment.conversation } }
                : {}),
              annotations,
            }),
          ),
        ),
        Effect.map((info) =>
          RemoteProcessHandle.RemoteProcessHandle.makeSync({ info, control, spaceId, definition, registry }),
        ),
      ),

    delegate: Effect.fnUntraced(function* ({ target, message, task, purpose }) {
      const encoded = message === undefined ? undefined : yield* content(message);
      const result = yield* call('delegate', [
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

    waitForThread: (thread) => call('waitForThread', [thread]),
  };
};

/**
 * The annotations a spawn stamps, folded as the local process manager folds them: `target` and `notify` are shorthand
 * for their annotations, and explicit annotations override both.
 */
const spawnAnnotations = (options: Agent.SpawnOptions | undefined): Annotation.Dictionary =>
  Annotation.buildDictionary((dictionary) => {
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
  'getContext',
  'addContext',
  'submitPrompt',
  'currentSession',
  'currentFeed',
  'currentAgent',
  'listSessions',
  'listAgents',
  'delegate',
]);
