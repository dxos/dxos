//
// Copyright 2026 DXOS.org
//

import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Array from 'effect/Array';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Match from 'effect/Match';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import * as Stream from 'effect/Stream';

import { AiService, OpaqueToolkit, Provider } from '@dxos/ai';
import { type AiServicePreset, TestAiService } from '@dxos/ai/testing';
import { TrajectoryStore } from '@dxos/assistant';
import {
  FeedTraceSink,
  LayerStack,
  ProcessManager,
  ProcessOperationInvoker,
  RemoteProcessManager,
  RemoteTraceMonitor,
  TriggerDispatcher,
  TriggerStateStore,
  UnifiedProcessManager,
  Verifier,
  configuredCredentialsLayer,
} from '@dxos/compute-runtime';
import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import * as Agent from '@dxos/compute/Agent';
import * as Credential from '@dxos/compute/Credential';
import * as Instructions from '@dxos/compute/Instructions';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Skill from '@dxos/compute/Skill';
import * as Trace from '@dxos/compute/Trace';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Feed, Hypergraph, Registry, Tag, Type } from '@dxos/echo';
import { registryLayer } from '@dxos/echo-client';
import { type TestContextService } from '@dxos/effect/testing';
import { DXN } from '@dxos/keys';

import { AgentService as AgentServiceRuntime } from '../agent-service/index.ts';
import { traceSinkPrettyLayer } from './trace-pretty-print.ts';

interface TestLayerOptions {
  aiServicePreset?: AiServicePreset;

  /**
   * Overrides the AI service entirely (e.g. a scripted model for deterministic e2e tests).
   * When set, `aiServicePreset` and `disableLlmMemoization` are ignored.
   */
  aiService?: Layer.Layer<AiService.AiService>;
  model?: DXN.DXN;
  /** Provider the model resolves through; defaults to `ollama` for the ollama preset, else `edge`. */
  provider?: DXN.DXN;
  operationHandlers?: OperationHandlerSet.OperationHandlerSet | OperationHandlerSet.OperationHandlerSet[];
  toolkits?: OpaqueToolkit.OpaqueToolkit[];
  types?: Type.AnyEntity[];
  skills?: Skill.Skill[];
  credentials?: Credential.ServiceCredential[];

  /**
   * Tracing configuration.
   * - `'feed'` persists trace events to a FeedTraceSink (queryable from the database).
   * @default 'noop'
   */
  tracing?: 'noop' | 'console' | 'pretty' | 'feed';

  disableLlmMemoization?: boolean;

  /**
   * Patterns matching run-specific values (e.g. timestamps derived from TestClock) that should be
   * canonicalized for memoized-conversation matching. Forwarded to `TestAiService`. Opt-in.
   */
  dynamicValuePatterns?: readonly RegExp[];

  /**
   * Options for the agent process (system prompt, tool backgrounding, delegation strategy, etc.).
   * The model defaults to the resolved test-layer model when not set here.
   */
  agent?: AgentServiceRuntime.Options;

  /**
   * Extra services to make available in the service broker.
   * Operations can depend on those services. They may themselves require the {@link Agent.Service}
   * (e.g. a service that wakes other conversations), which is served to them once it is built.
   */
  extraServices?: Layer.Layer<never, never, Agent.Service>;

  /**
   * Providers the service broker lists and builds, as a plugin's `Capabilities.ServiceProvider` are in the app:
   * what an operation that discovers a service (`ServiceBroker.query`) finds.
   */
  serviceProviders?: readonly Service.AnyProvider[];
}

export type AssistantTestServices =
  | LanguageModel.LanguageModel
  | Credential.CredentialsService
  | Agent.Service
  | AiService.AiService
  | Database.Service
  | Registry.Service
  | OpaqueToolkit.OpaqueToolkitProvider
  | Operation.Service
  | ProcessManager.Service
  | RemoteProcessManager.Service
  | ProcessOperationInvoker.Service
  | Process.ManagerService
  | AtomRegistry.AtomRegistry
  | OperationHandlerSet.OperationHandlerProvider
  | KeyValueStore.KeyValueStore
  | ServiceBroker.ServiceBroker
  | Trace.TraceService
  | Trace.TraceSink
  | FeedTraceSink.FeedTraceSink;

export const AssistantTestLayer = (
  options: TestLayerOptions = {},
): Layer.Layer<AssistantTestServices, never, TestContextService> => {
  const resolvedModel: DXN.DXN =
    options.model ??
    (options.aiServicePreset === 'ollama'
      ? DXN.make('com.openai.model.gpt-oss-20b.default')
      : DXN.make('com.anthropic.model.claude-opus-5.default'));

  // The catalog's shared model ids need a provider to resolve; pair the resolved model with the
  // provider its preset registers a resolver for.
  const resolvedProvider: DXN.DXN =
    options.provider ?? (options.aiServicePreset === 'ollama' ? Provider.ollama.id : Provider.edge.id);

  const agentOptions: AgentServiceRuntime.Options = { ...options.agent };
  agentOptions.defaultModel ??= resolvedModel;
  agentOptions.provider ??= resolvedProvider;

  // Resolved services may need `ProcessManager.Service`, but
  // `ProcessManager.layer` requires the `ServiceBroker` — a construction cycle. Resolve it by
  // sharing a late-bound holder: the resolver reads the manager lazily (only at resolution time,
  // when the manager exists), and a downstream layer fills the holder once it is built.
  const processManagerHolder: ProcessManagerHolder = {};
  const agentServiceHolder: AgentServiceHolder = {};

  return Layer.empty.pipe(
    // Captures must sit above the layers they read (a provideMerge chain feeds upward).
    Layer.provideMerge(captureAgentService(agentServiceHolder)),
    Layer.provideMerge(ProcessOperationInvoker.layer),
    Layer.provideMerge(AgentServiceRuntime.layer(agentOptions)),
    Layer.provideMerge(UnifiedProcessManager.layer),
    // A local test stack has no EDGE, so both the manager's remote half and `location: 'edge'` see
    // nothing.
    Layer.provideMerge(RemoteProcessManager.layerNoop),
    Layer.provideMerge(RemoteTraceMonitor.layerNoop),
    Layer.provideMerge(Trace.testTraceService({ meta: { processName: 'test' } })),
    // Order matters: in a `provideMerge` chain each layer's *requirements* are satisfied only by
    // layers added later (whose outputs feed it). `captureProcessManager` needs the manager, the
    // manager needs the `ServiceBroker`, and the resolver needs nothing (it reads the manager via
    // the holder), so they must appear in exactly this order.
    Layer.provideMerge(captureProcessManager(processManagerHolder)),
    Layer.provideMerge(
      ProcessManager.layer({ idGenerator: ProcessManager.SequentialIdGenerator }).pipe(Layer.provide(Verifier.layer())),
    ),
    Layer.provideMerge(AssistantTestServiceBrokerLayer(options, processManagerHolder, agentServiceHolder)),
    Layer.provideMerge(AiService.languageModel(DXN.getName(resolvedModel), { provider: resolvedProvider })),
    Layer.provideMerge(AssistantTestTracingLayer(options.tracing ?? 'noop')),
    Layer.provideMerge(
      options.aiService ??
        TestAiService({
          preset: options.aiServicePreset,
          disableMemoization: options.disableLlmMemoization,
          dynamicValuePatterns: options.dynamicValuePatterns,
        }),
    ),
    Layer.provideMerge(AssistantTestBaseLayer(options)),
    Layer.orDie,
  );
};

/** Late-bound reference to the {@link ProcessManager.Service}, filled once the manager is built. */
interface ProcessManagerHolder {
  current?: Context.Service.Shape<typeof ProcessManager.Service>;
}

/** Late-bound reference to the {@link Agent.Service}, filled once the service is built. */
interface AgentServiceHolder {
  current?: Context.Service.Shape<typeof Agent.Service>;
}

/** An {@link Agent.Service} that forwards to the holder's, so it can be handed out before that exists. */
const lateAgentService = (holder: AgentServiceHolder): Context.Service.Shape<typeof Agent.Service> => {
  const notBuilt = Effect.die(new Error('AgentService is not built yet.'));
  const late = <A, E, R>(use: (service: Agent.ServiceApi) => Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    Effect.suspend(() => (holder.current ? use(holder.current) : notBuilt));
  return {
    open: (chat, options) => late((service) => service.open(chat, options)),
    hydrate: () => late((service) => service.hydrate()),
    getContext: (chat) => late((service) => service.getContext(chat)),
    addContext: (chat, context) => late((service) => service.addContext(chat, context)),
    submitPrompt: (chat, prompt, options) => late((service) => service.submitPrompt(chat, prompt, options)),
    running: (chat) => late((service) => service.running(chat)),
    waitForCompletion: (chat) => late((service) => service.waitForCompletion(chat)),
    terminate: (chat) => late((service) => service.terminate(chat)),
    subscribeEphemeral: (chat, options) =>
      Stream.unwrap(late((service) => Effect.succeed(service.subscribeEphemeral(chat, options)))),
    currentSession: late((service) => service.currentSession),
    currentFeed: late((service) => service.currentFeed),
    currentAgent: late((service) => service.currentAgent),
    currentThread: late((service) => service.currentThread),
    enqueueMessage: (options) => late((service) => service.enqueueMessage(options)),
    setAlarm: (options) => late((service) => service.setAlarm(options)),
    listSessions: (options) => late((service) => service.listSessions(options)),
    listAgents: () => late((service) => service.listAgents()),
    spawn: (definition, options) => late((service) => service.spawn(definition, options)),
    delegate: (request) => late((service) => service.delegate(request)),
    waitForThread: (thread) => late((service) => service.waitForThread(thread)),
  };
};

/** Fills the {@link AgentServiceHolder}, letting the resolver serve operations that relay into agent sessions. */
const captureAgentService = (holder: AgentServiceHolder): Layer.Layer<never, never, Agent.Service> =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      holder.current = yield* Agent.Service;
    }),
  );

/** Fills the {@link ProcessManagerHolder} once the manager is available, breaking the build cycle. */
const captureProcessManager = (holder: ProcessManagerHolder): Layer.Layer<never, never, ProcessManager.Service> =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      holder.current = yield* ProcessManager.Service;
    }),
  );

/**
 * Service broker for testing.
 */
export const AssistantTestServiceBrokerLayer = (
  { extraServices = Layer.empty, serviceProviders = [] }: Pick<TestLayerOptions, 'extraServices' | 'serviceProviders'>,
  processManagerHolder: ProcessManagerHolder,
  agentServiceHolder: AgentServiceHolder = {},
) =>
  Layer.effect(
    ServiceBroker.ServiceBroker,
    Effect.gen(function* () {
      const services = yield* Effect.context<Database.Service>().pipe(
        Effect.map(Context.pick(Database.Service)),
        Effect.map(Layer.succeedContext),
      );

      const { db } = yield* Database.Service;

      // v4 dropped `Layer.toRuntime`; a built layer is its service context. The agent service is built
      // after the resolver (it needs it), so extra services reach it through the same late-bound holder.
      const extraServicesContext = yield* Layer.build(
        extraServices.pipe(Layer.provide(Layer.succeed(Agent.Service, lateAgentService(agentServiceHolder)))),
      );

      return ServiceBroker.compose(
        // As the app's client contributes it: operations that look an object up across spaces need it.
        ServiceBroker.succeed(Hypergraph.Service, () => Effect.succeed(Hypergraph.makeService(db.graph))),
        ServiceBroker.succeed(Agent.Service, () =>
          Effect.gen(function* () {
            // Read lazily (like the process manager): filled by `captureAgentService` before any
            // operation resolution runs.
            const agentService = agentServiceHolder.current;
            if (!agentService) {
              return yield* Effect.fail(new ServiceBroker.ServiceNotAvailableError(Agent.Service.key));
            }
            return agentService;
          }),
        ),
        yield* ServiceBroker.fromRequirements(
          Database.Service,
          OpaqueToolkit.OpaqueToolkitProvider,
          AiService.AiService,
          Registry.Service,
          Credential.CredentialsService,
        ),
        ServiceBroker.fromContext(extraServicesContext),
        new LayerStack.LayerStack({ layers: [...serviceProviders] }).getServiceBroker(),
      );
    }),
  );

/**
 * Only storage + registry.
 */
export const AssistantTestBaseLayer = ({
  operationHandlers = [],
  toolkits = [],
  types = [],
  credentials = [],
  skills = [],
}: Pick<TestLayerOptions, 'operationHandlers' | 'toolkits' | 'types' | 'skills' | 'tracing' | 'credentials'>) => {
  const toolkit = OpaqueToolkit.merge(...toolkits);
  const operationHandlersSet = Array.isArray(operationHandlers)
    ? OperationHandlerSet.merge(...operationHandlers)
    : operationHandlers;
  types.push(
    Skill.Skill,
    Instructions.Instructions,
    Operation.PersistentOperation,
    Feed.Feed,
    // The agent process runs on a chat, so every session — bare ones included — persists one.
    Agent.Session,
    Trigger.Trigger,
    Tag.Tag,
    ...TrajectoryStore.types,
  );
  types = Array.dedupeWith(types, (a, b) => Type.getTypename(a) === Type.getTypename(b));

  return Layer.empty.pipe(
    // A skill referenced by its registry URI resolves through the DATABASE's registry (production
    // wires that up via plugin-instructions' `RegistrySync`), which is not the `Registry.Service`
    // seeded below — so a seeded skill has to land in both, or such a ref silently resolves to
    // nothing and the conversation loses the skill.
    Layer.provideMerge(seedDatabaseRegistry(skills)),
    Layer.provideMerge(
      TestDatabaseLayer({
        spaceKey: 'fixed',
        types,
      }),
    ),
    Layer.provideMerge(configuredCredentialsLayer(credentials)),
    Layer.provideMerge(
      Layer.effect(
        Registry.Service,
        Effect.gen(function* () {
          const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
          const registry = yield* Registry.Service;
          const handlers = yield* handlerSet.handlers;
          registry.add(Operation.serializable(handlers));
          return registry;
        }),
      ),
    ),
    Layer.provideMerge(registryLayer({ initial: skills.flatMap(Skill.registryEntities) })),
    Layer.provideMerge(OpaqueToolkit.providerLayer(toolkit)),
    Layer.provideMerge(OperationHandlerSet.provide(operationHandlersSet)),
    Layer.provideMerge(KeyValueStore.layerMemory),
    Layer.provideMerge(AtomRegistry.layer),
    Layer.orDie,
  );
};

/** Registers the seeded skills with the database's registry, so their registry-URI refs resolve. */
const seedDatabaseRegistry = (skills: readonly Skill.Skill[]): Layer.Layer<never, never, Database.Service> =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      if (skills.length === 0) {
        return;
      }
      const { db } = yield* Database.Service;
      db.registry.add(skills.flatMap(Skill.registryEntities));
    }),
  );

const AssistantTestTracingLayer = (
  mode: 'noop' | 'console' | 'pretty' | 'feed',
): Layer.Layer<FeedTraceSink.FeedTraceSink | Trace.TraceSink, never, Database.Service> =>
  Match.value(mode).pipe(
    Match.when('noop', () => Layer.mergeAll(Trace.layerNoop, FeedTraceSink.layerNoop)),
    Match.when('console', () => Layer.mergeAll(Trace.layerConsole, FeedTraceSink.layerNoop)),
    Match.when('pretty', () => Layer.mergeAll(traceSinkPrettyLayer(), FeedTraceSink.layerNoop)),
    Match.when('feed', () => FeedTraceSink.layerLiveWithDirectSink),
    Match.exhaustive,
  );

interface TestLayerWithTriggersOptions extends TestLayerOptions {}

export type AssistantTestServicesWithTriggers = AssistantTestServices | TriggerDispatcher | TriggerStateStore;

export const AssistantTestLayerWithTriggers = (
  options: TestLayerWithTriggersOptions,
): Layer.Layer<AssistantTestServicesWithTriggers, never, TestContextService> =>
  // `Layer.provideMerge` (not `Layer.mergeAll`) at each step: `mergeAll` unions requirements without
  // letting sibling layers discharge one another, so `TriggerDispatcher`'s own dependency on
  // `TriggerStateStore`/`ProcessManager.Service`/`Database.Service` needs threading explicitly.
  TriggerDispatcher.layer({ timeControl: 'manual', startingTime: new Date('2025-09-05T15:01:00.000Z') }).pipe(
    Layer.provide(AtomRegistry.layer),
    Layer.provideMerge(TriggerStateStore.layerMemory),
    Layer.provideMerge(AssistantTestLayer(options)),
  );
