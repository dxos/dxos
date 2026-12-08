//
// Copyright 2026 DXOS.org
//
// @import-as-namespace
//

import type * as LanguageModel from 'effect/ai/LanguageModel';
import * as Cause from 'effect/Cause';
import * as Context from 'effect/Context';
import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as Queue from 'effect/Queue';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import { Sandbox, makeCodeModeTurnProducer } from '@dxos/agent-code-mode';
import { OpaqueToolkit } from '@dxos/ai';
import { AiSession, ToolExecutionServices, TrajectoryStore } from '@dxos/assistant';
import * as SkillManagerSkill from '@dxos/assistant-toolkit/SkillManagerSkill';
import {
  ProcessManager,
  RemoteProcessManager,
  RemoteTraceMonitor,
  UnifiedProcessManager,
  Verifier,
} from '@dxos/compute-runtime';
import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import * as ComputeAgent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Skill from '@dxos/compute/Skill';
import * as Trace from '@dxos/compute/Trace';
import { Database, Feed, Ref, Registry } from '@dxos/echo';
import { registryLayer } from '@dxos/echo-client';
import * as EffectEx from '@dxos/effect/EffectEx';
import { type ContentBlock, Message } from '@dxos/types';

import type * as Store from '../Store.ts';
import * as CodeIndex from './CodeIndex.ts';
import * as CodeIndexSkill from './CodeIndexSkill.ts';
import * as Events from './Events.ts';
import * as Fold from './Fold.ts';
import * as Log from './Log.ts';
import * as Models from './Models.ts';
import * as Review from './Review.ts';

/**
 * The agent: Composer's assistant running in code mode. Each turn is one `@dxos/agent-code-mode`
 * request over an in-memory ECHO database holding the project's feed; the model writes Effect
 * programs against the code index's services (`CodeIndex.ts`) with the code index skill bound.
 *
 * The project log stays the transcript: the turn's streamed blocks are written to it as they
 * arrive, so a client tailing the log watches the turn unfold and a reload replays it exactly. The
 * feed is seeded from the log's prose the first time a project runs in this process.
 */

export class AgentError extends Data.TaggedError('code-index/AgentError')<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

/** How many model round-trips one turn may take before it is cut off; a large diagram takes several rounds of queries. */
export const MAX_STEPS = 20;

export type TurnOptions = {
  readonly projectId: string;
  readonly text: string;
  /** Replaces the chat system prompt, for a turn with a dedicated job (e.g. the design explorer). */
  readonly system?: string;
  /** The id the turn's events carry; the sender passes its own so it can recognise the echo. */
  readonly turnId?: string;
  /** A model the user picked for this turn (`Models.choices`); the layer's own model otherwise. */
  readonly model?: string;
};

export interface Api {
  /** Runs one user turn to completion, appending everything it produces to the project's log. */
  readonly turn: (options: TurnOptions) => Effect.Effect<void, AgentError>;
}

export class Agent extends Context.Service<Agent, Api>()('code-index/Agent') {}

const describe = (cause: unknown): string =>
  Models.explainFailure(cause) ??
  (cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : JSON.stringify(cause));

const fail = (message: string) => (cause: unknown) => new AgentError({ message, cause });

/**
 * The operations code mode's `search` and `read` run on, over the assistant's database and registry. The code index
 * runs no other Composer operation, so any other has no handler here.
 */
const documentationOperations = Layer.effect(
  Operation.Service,
  Effect.gen(function* () {
    const services = yield* Effect.context<Database.Service | Registry.Service>();
    const { Search, ReadSkill } = SkillManagerSkill.Operations;
    // Through the search itself, not its handler: the handler declares the agent's services, which no turn here has.
    const run = (op: Operation.Definition.Any, input: unknown): Effect.Effect<unknown, Operation.NoHandlerError> => {
      switch (op.meta.key) {
        case Search.meta.key:
          return Schema.decodeUnknownEffect(Search.input)(input).pipe(
            Effect.flatMap(SkillManagerSkill.searchDocumentation),
            // It asks the operations which plugins are disabled; none are here, and it takes a failure as none.
            Effect.provideService(Operation.Service, service),
            Effect.provideContext(services),
            Effect.orDie,
          );
        case ReadSkill.meta.key:
          return Effect.gen(function* () {
            const { handler } = yield* OperationHandlerSet.getHandler(SkillManagerSkill.Handlers, ReadSkill);
            return yield* handler(yield* Schema.decodeUnknownEffect(ReadSkill.input)(input));
          }).pipe(Effect.provideContext(services), Effect.orDie);
        default:
          return Effect.fail(new Operation.NoHandlerError(op.meta.key));
      }
    };
    const invoke = <I, O>(op: Operation.Definition<I, O>, input: unknown): Effect.Effect<O, Operation.NoHandlerError> =>
      run(op, input).pipe(Effect.flatMap(Schema.decodeUnknownEffect(op.output)), Effect.orDie);
    const service: Operation.OperationService = {
      invoke: (op, ...[input]) => invoke(op, input),
      schedule: () => Effect.void,
      invokePromise: (op, ...[input]) =>
        EffectEx.runPromise(
          invoke(op, input).pipe(Effect.match({ onSuccess: (data) => ({ data }), onFailure: (error) => ({ error }) })),
        ),
    };
    return service;
  }),
);

/** Runs each `eval` call as a child process of the turn's, as code mode requires; it serves no operations of its own. */
const processManager = UnifiedProcessManager.layer.pipe(
  Layer.provideMerge(
    ProcessManager.layer({ idGenerator: ProcessManager.SequentialIdGenerator }).pipe(Layer.provide(Verifier.layer())),
  ),
  Layer.provideMerge(RemoteProcessManager.layerNoop),
  Layer.provideMerge(RemoteTraceMonitor.layerNoop),
  Layer.provide(Layer.succeed(ServiceBroker.ServiceBroker, ServiceBroker.empty)),
  Layer.provide(KeyValueStore.layerMemory),
  Layer.provide(OperationHandlerSet.provide(OperationHandlerSet.make())),
  Layer.provide(AtomRegistry.layer),
  Layer.provide(Trace.layerNoop),
);

/** The assistant's runtime: an in-memory database, a registry holding the code index skill, and the tool services. */
const runtimeLayer = ToolExecutionServices.pipe(
  Layer.provideMerge(processManager),
  Layer.provideMerge(documentationOperations),
  // Code mode states the Skill Manager's lookups, so their definitions must resolve even where no handler runs here.
  Layer.provideMerge(
    Layer.effect(
      Registry.Service,
      Effect.gen(function* () {
        const registry = yield* Registry.Service;
        registry.add(Operation.serializable(yield* SkillManagerSkill.Handlers.handlers));
        return registry;
      }),
    ),
  ),
  Layer.provideMerge(registryLayer({ initial: [CodeIndexSkill.skill] })),
  Layer.provideMerge(OpaqueToolkit.providerLayer(OpaqueToolkit.empty)),
  Layer.provideMerge(OperationHandlerSet.provide(OperationHandlerSet.empty)),
  Layer.provideMerge(
    TestDatabaseLayer({
      types: [Skill.Skill, Feed.Feed, ComputeAgent.Session, ...TrajectoryStore.types],
    }),
  ),
);

/** The project's prose, as the feed's messages: what the model reads back from earlier turns. */
const historyOf = (state: Fold.State): Message.Message[] =>
  state.turns.map((turn) => Message.make({ sender: { role: turn.role }, blocks: [{ _tag: 'text', text: turn.text }] }));

/** What a tool result block says, as the log records it: the printed text, which the block holds JSON-encoded. */
const resultText = (block: ContentBlock.ToolResult): string => {
  const value = block.error ?? block.result;
  if (typeof value !== 'string') {
    return JSON.stringify(value ?? '');
  }
  try {
    const decoded: unknown = JSON.parse(value);
    return typeof decoded === 'string' ? decoded : value;
  } catch {
    return value;
  }
};

/** The code an `eval` call ran, read from its JSON input. */
const codeOf = (block: ContentBlock.ToolCall): string => {
  try {
    const input: unknown = JSON.parse(block.input || '{}');
    return typeof input === 'object' && input !== null && 'code' in input && typeof input.code === 'string'
      ? input.code
      : block.input;
  } catch {
    return block.input;
  }
};

/** A block event's payload: both the streaming and the settled kind carry the same fields. */
const isBlockEvent = Schema.is(Trace.CompleteBlock.schema);

/** One thing the turn produced, in order, for the log writer. */
type Output =
  | { readonly _tag: 'partial'; readonly messageId: string; readonly text: string }
  | {
      readonly _tag: 'complete';
      readonly messageId: string;
      readonly role: string;
      readonly block: ContentBlock.Any;
    }
  | { readonly _tag: 'present'; readonly presented: Events.Presented }
  | { readonly _tag: 'clear' };

const make = Effect.gen(function* () {
  const log = yield* Log.Log;
  const stores = yield* Effect.context<Log.Log | Store.Store>();
  const index = yield* Effect.context<CodeIndex.Rdf | CodeIndex.Symbols | CodeIndex.DesignService>();
  // The model is captured from the layer's own context: a turn is driven by an RPC handler that has no idea which
  // provider was selected at startup.
  const models = yield* Effect.context<LanguageModel.LanguageModel>();
  const runtime = yield* Layer.build(runtimeLayer);
  // Optional so a test runs every turn on the one model it scripts.
  const chooser = yield* Effect.serviceOption(Models.Chooser);
  // Optional so a workspace with no reporting credentials, and every test, runs turns unreviewed.
  const reviewer = yield* Effect.serviceOption(Review.Reviewer);

  const database = Context.get(runtime, Database.Service);
  // The skill is bound by its registry URI, which resolves through the database's registry.
  database.db.registry.add([CodeIndexSkill.skill]);
  const feeds = new Map<string, Feed.Feed>();

  /** The project's feed, created on its first turn in this process with the code index skill bound. */
  const feedFor = (projectId: string) =>
    Effect.gen(function* () {
      const existing = feeds.get(projectId);
      if (existing) {
        return existing;
      }
      const entries = yield* log.read(projectId).pipe(Effect.mapError(fail('Cannot read project log')));
      const feed = yield* Database.add(TrajectoryStore.makeFeed());
      yield* Database.add(ComputeAgent.makeSession({ feed: Ref.make(feed) }));
      // The prompt was appended before the feed existed, and the turn records it itself.
      yield* TrajectoryStore.appendMessages(feed, historyOf(Fold.fold(entries.slice(0, -1))));
      yield* Effect.acquireUseRelease(
        Effect.promise(async () => {
          const session = new AiSession.Session({ feed, runtime: Context.make(Database.Service, database) });
          await session.open();
          return session;
        }),
        (session) => Effect.promise(() => session.context.bind({ skills: [Skill.makeRef(CodeIndexSkill.skill)] })),
        (session) => Effect.promise(() => session.close()),
      );
      yield* Database.flush();
      feeds.set(projectId, feed);
      return feed;
    }).pipe(Effect.provideService(Database.Service, database));

  /**
   * Writes what the turn produced to the log, in order, and counts the model's steps. Code mode settles each inline
   * tag (a `<reference>`) as a block of its own, so consecutive prose blocks are one run: its deltas stream under the
   * run's first message id, and it settles as one message when something other than prose follows, or the turn ends.
   */
  const writer = (projectId: string, turnId: string, outputs: Queue.Queue<Output, Cause.Done>) => {
    const streamed = new Map<string, string>();
    let run: { readonly id: string; text: string } | undefined;
    let lastCall: string | undefined;
    let steps = 1;

    /** The open run, opened under `messageId` if there is none. */
    const current = (messageId: string) => (run ??= { id: messageId, text: '' });

    const settle: Effect.Effect<void, Log.LogError> = Effect.suspend(() => {
      const settled = run;
      run = undefined;
      return settled === undefined || settled.text.trim().length === 0
        ? Effect.void
        : log
            .append(
              projectId,
              new Events.AssistantMessage({ text: settled.text.trim(), messageId: settled.id, turnId }),
            )
            .pipe(Effect.andThen(log.compact(projectId, settled.id)));
    });

    const write = (output: Output): Effect.Effect<void, Log.LogError> => {
      switch (output._tag) {
        case 'partial': {
          const before = streamed.get(output.messageId) ?? '';
          if (!output.text.startsWith(before) || output.text.length === before.length) {
            return Effect.void;
          }
          streamed.set(output.messageId, output.text);
          return log
            .append(
              projectId,
              new Events.AssistantDelta({
                messageId: current(output.messageId).id,
                delta: output.text.slice(before.length),
                turnId,
              }),
            )
            .pipe(Effect.asVoid);
        }
        case 'complete': {
          const { block, messageId } = output;
          switch (block._tag) {
            // The prompt is settled too, and it is already in the log as the `UserMessage`.
            case 'text':
              return Effect.sync(() => {
                if (output.role === 'assistant') {
                  current(messageId).text += block.text;
                }
              });
            case 'toolCall':
              lastCall = block.toolCallId;
              steps++;
              return settle.pipe(
                Effect.andThen(
                  log.append(projectId, new Events.ToolCall({ callId: block.toolCallId, code: codeOf(block), turnId })),
                ),
                Effect.asVoid,
              );
            case 'toolResult':
              return settle.pipe(
                Effect.andThen(
                  log.append(
                    projectId,
                    new Events.ToolResult({
                      callId: block.toolCallId,
                      ok: block.error === undefined,
                      output: resultText(block),
                    }),
                  ),
                ),
                Effect.asVoid,
              );
            default:
              return Effect.void;
          }
        }
        case 'present':
          return settle.pipe(
            Effect.andThen(log.append(projectId, new Events.Presented({ ...output.presented, callId: lastCall }))),
            Effect.asVoid,
          );
        case 'clear':
          return settle.pipe(Effect.andThen(log.append(projectId, new Events.CanvasCleared())), Effect.asVoid);
      }
    };
    return Stream.fromQueue(outputs).pipe(
      Stream.runForEach(write),
      Effect.andThen(settle),
      Effect.map(() => steps),
    );
  };

  const turn: Api['turn'] = ({ projectId, text, system, model, turnId = Events.newTurnId() }) =>
    Effect.gen(function* () {
      yield* log
        .append(projectId, new Events.UserMessage({ text, turnId, model }))
        .pipe(Effect.mapError(fail('Cannot record turn')));
      const feed = yield* feedFor(projectId);

      const outputs = yield* Queue.unbounded<Output, Cause.Done>();
      const offer = (output: Output) => Effect.sync(() => Queue.offerUnsafe(outputs, output));
      const writing = yield* writer(projectId, turnId, outputs).pipe(Effect.orDie, Effect.forkScoped);

      // The trace is where a request reports its blocks as they stream and as they settle.
      const trace: Trace.Writer = {
        write: (event, data) => {
          if (event.key === Trace.PartialBlock.key && isBlockEvent(data)) {
            if (data.role === 'assistant' && data.block._tag === 'text') {
              Queue.offerUnsafe(outputs, { _tag: 'partial', messageId: data.messageId, text: data.block.text });
            }
          } else if (event.key === Trace.CompleteBlock.key && isBlockEvent(data)) {
            Queue.offerUnsafe(outputs, {
              _tag: 'complete',
              messageId: data.messageId,
              role: data.role,
              block: data.block,
            });
          }
        },
      };

      const services = yield* Layer.build(
        CodeIndex.projectLayer({
          projectId,
          present: (presented) => offer({ _tag: 'present', presented }),
          clear: offer({ _tag: 'clear' }),
        }),
      ).pipe(Effect.provideContext(stores));

      const producer = yield* makeCodeModeTurnProducer({
        dialect: CodeIndexSkill.dialect(Context.merge(index, services)),
        sandbox: Sandbox.inProcess,
        maxTurns: MAX_STEPS,
      })({
        chat: ComputeAgent.makeSession({ feed: Ref.make(feed) }),
        feed,
        runtime: Context.make(Database.Service, database),
        instructions: [],
      });

      const picked = chooser._tag === 'Some' ? chooser.value.languageModel(model) : undefined;
      const languageModel =
        picked === undefined ? models : yield* Layer.build(picked).pipe(Effect.mapError(fail('Cannot load the model')));
      yield* producer.runTurn({ prompt: text, system }).pipe(
        Effect.provideContext(Context.merge(runtime, languageModel)),
        Effect.provideService(Trace.TraceService, trace),
        Effect.mapError((cause) => new AgentError({ message: describe(cause), cause })),
      );
      // Everything the turn traced is written before it is closed.
      yield* Queue.end(outputs);
      const steps = yield* Fiber.join(writing);
      yield* log
        .append(projectId, new Events.TurnEnded({ steps, turnId }))
        .pipe(Effect.asVoid, Effect.mapError(fail('Cannot close turn')));
    }).pipe(
      Effect.scoped,
      // A failed turn is a recorded fact, not a lost one: the transcript says what went wrong and
      // the next turn starts from a consistent log.
      Effect.tapError((error) =>
        log.append(projectId, new Events.TurnFailed({ message: error.message, turnId })).pipe(Effect.ignore),
      ),
      // An interrupted turn (the server shutting down) is closed too: only a `TurnFailed` or
      // `TurnEnded` clears `running`, so a reload would otherwise show it working forever.
      Effect.onInterrupt(() =>
        log
          .append(projectId, new Events.TurnFailed({ message: 'Interrupted before the turn finished.', turnId }))
          .pipe(Effect.ignore),
      ),
      // Reviewed once closed, apart from the turn so the user never waits on it; an interrupted turn
      // is the server stopping, which says nothing about how the agent did.
      Effect.onExit((exit) =>
        reviewer._tag === 'Some' && !Exit.hasInterrupts(exit)
          ? reviewer.value.schedule({ projectId, turnId, system: system ?? CodeIndexSkill.instructions() })
          : Effect.void,
      ),
    );

  return { turn } satisfies Api;
});

export const layer: Layer.Layer<
  Agent,
  never,
  Log.Log | Store.Store | CodeIndex.Rdf | CodeIndex.Symbols | CodeIndex.DesignService | LanguageModel.LanguageModel
> = Layer.effect(Agent, make);
