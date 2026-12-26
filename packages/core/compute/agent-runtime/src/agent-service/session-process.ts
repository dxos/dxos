//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import * as DateTime from 'effect/DateTime';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Struct from 'effect/Struct';

import { AiService, OpaqueToolkit } from '@dxos/ai';
import {
  type DelegationStrategy,
  type Extension,
  Harness,
  type MakeTurnProducer,
  Steps,
  Supervisor,
  type ThreadingOptions,
  TrajectoryStore,
} from '@dxos/assistant';
import { OperationProcess } from '@dxos/compute-runtime';
import * as Agent from '@dxos/compute/Agent';
import * as Credential from '@dxos/compute/Credential';
import type * as Hook from '@dxos/compute/Hook';
import * as MachineService from '@dxos/compute/MachineService';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Skill from '@dxos/compute/Skill';
import * as SqlService from '@dxos/compute/SqlService';
import * as StorageService from '@dxos/compute/StorageService';
import * as Trajectory from '@dxos/compute/Trajectory';
import * as Workspace from '@dxos/compute/Workspace';
import { Annotation, Database, Feed, Obj, Ref, Registry } from '@dxos/echo';
import { type DXN } from '@dxos/keys';
import { log } from '@dxos/log';
import { Actor, ContentBlock, Message } from '@dxos/types';

import { mcpServerTypes } from '../mcp-server-types.ts';
import { buildExtensions } from './contributed-extensions.ts';
import { type McpEndpointOf, loadMcpServers } from './mcp-servers.ts';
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
   * The opt-in extensions, read when the process spawns: steps the agent keeps and is held to, and a supervisor turn
   * that plans each prompt into steps before any work starts (which needs steps), then those plugins contribute.
   */
  extensions?: () => ExtensionOptions | undefined;

  /** The key of the device the process runs on, which picks the session's folder there (see `Workspace`). */
  device?: () => string | undefined;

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

export type ExtensionOptions = {
  readonly steps?: boolean | Steps.Options;
  readonly supervisor?: boolean;
  /** Built for each session, and called after the two above. */
  readonly contributed?: readonly Extension.Definition[];
};

export const SESSION_PROCESS_KEY = 'org.dxos.testing.process.agent';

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
 * the same {@link Agent.SessionControlRpcs}, so a session drives it without knowing which one it is. Its
 * requirements are its own; the host resolves them when it spawns the process.
 */
export type SessionProcessDefinition = Operation.Durable<AgentInput, void, any, Agent.SessionControlRpc>;

/**
 * Hosts a persistent, suspendible agent that can process a number of prompts: the `Harness` of one chat, bound to
 * the process API. The process target is a chat DXN.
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
      // Needed in the fiber's context — the BYOK HTTP client's per-request callback reads it.
      Credential.CredentialsService,
      // Bound to this process: code-mode `eval` resolves a service no operation exposes with `ServiceBroker.get`.
      ServiceBroker.ServiceBroker,
    ],
    // Where the host has one, `TrajectoryCache` keeps its checkpoints there, shared with the chat UI on this device.
    // The machines are what contributed extensions read the session's folder with.
    optionalServices: [SqlService.SqlService, MachineService.MachineService],
    rpcs: Agent.SessionControlRpcs,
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

        // A child is spawned from whichever callback asks, so the services a spawn needs are taken here once and
        // sit under that callback's own context.
        const spawnServices = yield* Effect.context<
          Process.ManagerService | OperationHandlerSet.OperationHandlerProvider
        >();
        const withSpawnServices = <A, E>(
          effect: Effect.Effect<A, E, Process.ManagerService | OperationHandlerSet.OperationHandlerProvider>,
        ): Effect.Effect<A, E> =>
          Effect.context<never>().pipe(
            Effect.flatMap((current) => Effect.provide(effect, Context.merge(spawnServices, current))),
          );
        const host: Harness.Host = {
          spawnChild: (operation, input) =>
            Process.spawn(OperationProcess.make(operation), input, {
              environment: { conversation: Obj.getURI(feed) },
              traceMeta: { conversation: Ref.make(feed) },
            }).pipe(
              Effect.map((handle) => handle.pid),
              withSpawnServices,
            ),
          awaitChild: (child) =>
            Process.ManagerService.pipe(
              Effect.flatMap((manager) => manager.attach(child)),
              Effect.mapError(() => new Harness.ChildGoneError()),
              Effect.flatMap((handle) => Effect.exit(Process.awaitOutput(handle))),
              withSpawnServices,
            ),
          stopChild: (child) =>
            Process.ManagerService.pipe(
              Effect.flatMap((manager) => manager.attach(child)),
              Effect.flatMap((handle) => handle.terminate()),
              Effect.ignore,
              withSpawnServices,
            ),
        };

        const mcpContext = yield* Effect.context<
          Database.Service | Operation.Service | Credential.CredentialsService | Registry.Service
        >();
        const enabled = options.extensions?.();
        const threading = options.threading?.();
        const { db } = yield* Database.Service;
        const machines = Option.getOrUndefined(yield* Effect.serviceOption(MachineService.MachineService));
        const contributed = yield* buildExtensions(enabled?.contributed ?? [], {
          chat,
          feed,
          machines,
          workspace: machines
            ? Effect.suspend(() => Workspace.resolve(chat, options.device?.())).pipe(
                Effect.provideService(MachineService.MachineService, machines),
              )
            : Effect.succeed(undefined),
        });
        const harness = yield* Harness.make({
          extensions: [
            ...(enabled?.steps || enabled?.supervisor
              ? [Steps.extension({ chat, feed, db }, typeof enabled.steps === 'object' ? enabled.steps : {})]
              : []),
            ...(enabled?.supervisor ? [Supervisor.extension({ threads: threading !== undefined })] : []),
            ...contributed,
          ],
          chat,
          feed,
          instructions,
          host,
          systemPrompt: options.systemPrompt,
          makeTurnProducer: options.makeTurnProducer,
          defaultModel: options.defaultModel,
          provider: options.provider,
          enableToolBackgrounding: options.enableToolBackgrounding,
          delegationStrategy: options.delegationStrategy,
          threading,
          mcpServers: loadMcpServers({ feed, endpointOf: options.mcpEndpoint }).pipe(Effect.provide(mcpContext)),
          hooks: options.hooks,
          aroundTurn: withTurnStatus(chat),
        });
        // The producers end with the process; what is queued and what still runs stays for the process that resumes.
        const closeServices = yield* Effect.context<Database.Service | StorageService.StorageService>();
        yield* Effect.addFinalizer(() => harness.close.pipe(Effect.provide(closeServices)));
        yield* Effect.forkScoped(Steps.recordTasks(chat, feed));

        // Each call to the harness answers with when to call it next; the process API is how this host does that.
        const follow = (wake: Harness.Wake) =>
          Effect.gen(function* () {
            if (wake.at !== undefined) {
              const now = yield* DateTime.now;
              yield* ctx.setAlarm(Math.max(0, wake.at - DateTime.toEpochMillis(now)));
            } else if (wake.settled) {
              if (options.resident) {
                log('agent work complete, staying resident');
              } else {
                log('agent work complete, succeeding');
                ctx.succeed();
              }
            }
          });
        // The harness is closed only when this process ends, after which nothing calls it.
        const call = <R>(op: Effect.Effect<Harness.Wake, Harness.HarnessClosedError, R>) =>
          op.pipe(Effect.orDie, Effect.flatMap(follow));

        yield* follow(harness.wake());

        return {
          // Runs on a fresh spawn only, never on a resume, which is what a hibernated process gets.
          onSpawn: () => harness.discardInherited.pipe(Effect.orDie),
          // Control plane (§4.3): handlers run on the host process's server fiber, writing their
          // durable effect to the feed inline.
          rpcHandlers: yield* Agent.SessionControlRpcs.toHandlers({
            setAlarm: Effect.fn(function* ({ at, message }) {
              yield* call(harness.setAlarm(DateTime.toEpochMillis(at), message ?? undefined));
            }),
            enqueueMessage: Effect.fn(function* ({ content }) {
              const message = Message.make({ sender: { role: 'user' }, blocks: [...content] });
              yield* call(harness.submit({ message, self: true }));
            }),
          }),
          onInput: (input: AgentInput) =>
            call(harness.submit({ message: makeInputMessage(input), thread: inputThread(input) })),
          // One step an alarm: the process API persists between alarms, so a longer run would hold its state unsaved.
          onAlarm: () => call(harness.run({ steps: 1 })),
          onChildEvent: (event) => (event._tag === 'exited' ? call(harness.childExited(event.pid)) : Effect.void),
        };
      }),
    ),
  );
