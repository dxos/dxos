//
// Copyright 2026 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import type { Evalite } from 'evalite';
import { afterAll } from 'vitest';

import { AgentService as AgentSessions } from '@dxos/agent-runtime';
import { AiService, AiUsage, Model } from '@dxos/ai';
import { AiServiceTestingPreset } from '@dxos/ai/testing';
import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import type * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import { type TestHarness } from '@dxos/app-framework/testing';
import { AiContext, type MakeTurnProducer, TrajectoryStore } from '@dxos/assistant';
import * as AgentOperation from '@dxos/assistant-toolkit/AgentOperation';
import { Config } from '@dxos/client';
import { FeedTraceSink } from '@dxos/compute-runtime';
import * as Agent from '@dxos/compute/Agent';
import * as Instructions from '@dxos/compute/Instructions';
import * as Operation from '@dxos/compute/Operation';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import type * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { EDGE_URLS } from '@dxos/config';
import { Database, Feed, Obj, Ref, Registry, Tag, type Type } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN, type SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';
import * as AssistantCapabilities from '@dxos/plugin-assistant/AssistantCapabilities';
import * as AssistantPlugin from '@dxos/plugin-assistant/AssistantPlugin';
import * as ChatRequest from '@dxos/plugin-assistant/ChatRequest';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientPlugin from '@dxos/plugin-client/ClientPlugin';
import { initializeIdentity } from '@dxos/plugin-client/testing';
import * as InboxPlugin from '@dxos/plugin-inbox/InboxPlugin';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import * as SpacePlugin from '@dxos/plugin-space/SpacePlugin';
import * as Harness from '@dxos/plugin-testing/Harness';
import { Employer, Message, Organization, Person } from '@dxos/types';
import { trim } from '@dxos/util';

import * as Observe from './Observe.ts';
import * as Scorer from './Scorer.ts';
import { getDefaultSkills } from './skills.ts';
import * as Transcript from './Transcript.ts';
import * as Usage from './Usage.ts';

const DEFAULT_MODEL: DXN.DXN = DXN.make('com.anthropic.model.claude-opus-5.default');

/** Per-eval fallback; scenarios with more tool round-trips should pass an explicit `timeout`. */
const DEFAULT_EVAL_TIMEOUT_MILLIS = 60_000;

class EvalTimeoutError extends Data.TaggedError('EvalTimeoutError')<{ millis: number }> {}

/** What a graded incomplete session returns in place of the agent's output. */
export type AgentIncomplete =
  | { readonly timedOut: true; readonly millis: number }
  | { readonly failed: true; readonly error: string };

/** The failure a graded session ended in, as one line the scorers and a reader can use. */
const describeCause = (cause: unknown): string =>
  cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause);

/** Room after the agent's budget for the harness to be stood up and torn down around it. */
const GRADE_GRACE_MILLIS = 5 * 60 * 1_000;

/** Distinguishes the open sessions of concurrently running rows, variants and files. */
let nextRunId = 0;
let nextTranscript = 0;

/**
 * Tags a failure as coming specifically from the agent's own `RunInstructions` invocation —
 * distinct from a harness setup/disposal problem or other infrastructure failure, neither of
 * which is "the agent failed as instructed" (see `expect: 'failure'` handling below).
 */
class AgentRunFailure extends Data.TaggedError('AgentRunFailure')<{ cause: unknown }> {}

const SYSTEM_INSTRUCTIONS = trim`
  You are running within an evaluation environment.
  The prompt is the specification for the eval.
  Perform the instructions precisely and do not deviate.
  Do not fake any work if the provided tools don't work.
  The goal is to measure real behavior, so be honest about the results.
  If available tools prevented you from completing the task fully, report the failure.
  Do not fall back on your own knowledge, only use the tools provided.
`;

/**
 * The EDGE the harness reaches for a model it serves, and for the sandbox. Preview unless
 * overridden: it is what clients in the field reach, and dev does not serve every model route.
 */
const EDGE_URL = process.env.DX_EDGE_BASE_URL ?? EDGE_URLS.preview;

/**
 * Whether a model is served through EDGE with the harness identity, the way the app serves it,
 * rather than by the direct testing preset with a vendor key. DeepSeek goes direct only when
 * `DEEPSEEK_API_KEY` is set; otherwise the edge path needs nothing but the identity the run creates.
 */
const servedByEdge = (model: DXN.DXN): boolean =>
  Model.developer(model) === 'com.deepseek' && !process.env.DEEPSEEK_API_KEY;

const directAiService = (model: DXN.DXN): Promise<AiService.Service> =>
  AiService.tag.pipe(
    Effect.provide(AiServiceTestingPreset(Model.developer(model) === 'com.deepseek' ? 'deepseek' : 'direct')),
    EffectEx.runAndForwardErrors,
  );

/**
 * Contributes an alternative turn engine to the run. `AgentServiceSpec` reads this registry once,
 * when its layer materializes, so the module has to be there at Startup rather than contributed
 * later.
 */
const turnProducerPlugin = (makeTurnProducer: MakeTurnProducer): Plugin.Plugin =>
  Plugin.make(
    Plugin.define(
      Plugin.makeMeta({
        key: DXN.make('org.dxos.eval.plugin.turnProducer'),
        name: 'Eval turn producer',
      }),
    ).pipe(
      Plugin.addModule({
        id: 'org.dxos.eval.plugin.turnProducer.module.producer',
        activatesOn: ActivationEvents.Startup,
        provides: [AssistantCapabilities.AgentTurnProducer],
        activate: () =>
          Effect.succeed([Capability.contribute(AssistantCapabilities.AgentTurnProducer, makeTurnProducer)]),
      }),
    ),
  )();

const createDefaultPlugins = async (options: {
  plugins?: Plugin.Plugin[];
  types?: Type.AnyEntity[];
  config?: Config;
  model: DXN.DXN;
  makeTurnProducer?: MakeTurnProducer;
  record: (call: AiUsage.Call) => void;
}): Promise<Plugin.Plugin[]> => [
  ClientPlugin.make({
    // The scenario's config first; the edge URL only fills in where it left one out.
    config: new Config(options.config?.values ?? {}, { runtime: { services: { edge: { url: EDGE_URL } } } }),
    types: [
      Organization.Organization,
      Person.Person,
      Employer.Employer,
      Tag.Tag,
      Mailbox.Mailbox,
      ...(options.types ?? []),
    ],
  }),
  AssistantPlugin.make({
    // The plugin's own resolvers serve an EDGE model through EDGE, authenticated as the run.
    aiServiceMiddleware: servedByEdge(options.model)
      ? (upstream) => AiUsage.instrument(upstream, options.record)
      : await directAiService(options.model).then((direct) => () => AiUsage.instrument(direct, options.record)),
  }),
  RoutinePlugin.make(),
  InboxPlugin.make(),
  SpacePlugin.make({}),
  ...(options.makeTurnProducer ? [turnProducerPlugin(options.makeTurnProducer)] : []),
  ...(options.plugins ?? []),
];

const seedInstructions = (instructions: Instructions.Instructions) =>
  Effect.gen(function* () {
    for (const skillRef of instructions.skills) {
      const skill = yield* Database.load(skillRef);
      yield* Database.add(skill);
    }
    yield* Database.add(instructions);
    yield* Database.flush();
  });

const runInstructions = <I>(
  harness: TestHarness,
  instructions: Instructions.Instructions,
  model: DXN.DXN,
  spaceId: SpaceId,
  input: I,
  sessionChat?: boolean,
  seededChat?: Ref.Ref<Agent.Session>,
) =>
  harness.runPromise(
    Effect.gen(function* () {
      yield* seedInstructions(instructions);

      let chatRef: Ref.Ref<Agent.Session> | undefined = seededChat;
      if (!chatRef && sessionChat) {
        const feed = yield* Database.add(Feed.make());
        const chat = yield* Database.add(Agent.makeSession({ feed: Ref.make(feed), name: 'Eval Chat' }));
        yield* Database.flush();
        chatRef = Ref.make(chat);
      }

      return yield* Operation.invoke(
        AgentOperation.RunInstructions,
        {
          instructions: Ref.make(instructions),
          input,
          systemInstructions: SYSTEM_INSTRUCTIONS,
          model,
          ...(chatRef ? { chat: chatRef } : {}),
        },
        { spaceId },
      );
    }).pipe(Effect.provide(ServiceBroker.provide({ space: spaceId }, Database.Service))),
  );

/**
 * Runs the instructions as an agent session (`AgentService`) rather than through `RunInstructions`,
 * which always drives its own `AiSession` and so never consults a contributed turn engine. The
 * session's process picks the engine from `AssistantCapabilities.AgentTurnProducer`, so a variant's
 * `makeTurnProducer` is what actually produces its turns. There is no `completeJob` in this path:
 * the agent's output is its final reply, and the scorers grade the space it left.
 */
const runAgentSession = <I>(
  harness: TestHarness,
  instructions: Instructions.Instructions,
  model: DXN.DXN,
  spaceId: SpaceId,
  input: I,
  seededChat?: Ref.Ref<Agent.Session>,
  conversation?: Conversation<I>,
  transcript: Scorer.Turn[] = [],
  requestContext?: ChatRequest.Context,
) =>
  harness.runPromise(
    Effect.gen(function* () {
      yield* seedInstructions(instructions);
      const textDoc = yield* Database.load(instructions.text);
      const prompt = [
        SYSTEM_INSTRUCTIONS,
        Template.process(textDoc.content, typeof input === 'object' && input !== null ? input : undefined),
        ...(input === undefined || input === null ? [] : [`<input>${JSON.stringify(input)}</input>`]),
      ].join('\n\n');

      const context = [...(instructions.objects ?? [])];
      const agent = seededChat
        ? yield* sessionOnChat(yield* Database.load(seededChat), instructions.skills, context, model)
        : yield* AgentSessions.createSession({
            skills: yield* Effect.forEach(instructions.skills, (ref) => Database.load(ref)),
            model,
            context,
          });
      // Each turn's reply is every assistant text since its prompt: a turn may span several messages.
      let seen = 0;
      const turn = (text: string, said = text, attached?: ChatRequest.Context) =>
        Effect.gen(function* () {
          transcript.push({ role: 'user', text: said });
          yield* Agent.sendEvent(
            {
              content: ChatRequest.createPromptContent({ message: text, context: attached }),
              target: { kind: 'session', session: agent.chat },
            },
            { wait: true },
          );
          const messages = yield* TrajectoryStore.messages(agent.feed);
          const reply = messages
            .slice(seen)
            .filter((message) => message.sender.role === 'assistant')
            .map(Message.extractText)
            .filter((text) => text.length > 0)
            .join('\n\n');
          seen = messages.length;
          transcript.push({ role: 'assistant', text: reply });
          return reply;
        });

      const opening = conversation?.opening(input);
      // The request context rides the opening prompt only, as the app attaches it to the message it was captured for.
      let reply = yield* opening === undefined
        ? turn(prompt, prompt, requestContext)
        : turn(`${prompt}\n\n${opening}`, opening, requestContext);
      for (let turns = 1; conversation && turns < conversation.maxTurns; turns++) {
        const next = yield* conversation.reply({ input, transcript });
        if (next === undefined) {
          break;
        }
        reply = yield* turn(next);
      }
      return reply.length > 0 ? reply : undefined;
    }).pipe(
      Effect.scoped,
      Effect.provide(ServiceBroker.provide({ space: spaceId }, Database.Service, Agent.Service, Registry.Service)),
    ),
  );

/**
 * A session on a chat the seed provided, bound the way `createSession` binds a fresh one: chat-scoped
 * tools then see the seeded chat and its state rather than a new one.
 */
const sessionOnChat = (
  chat: Agent.Session,
  skills: readonly Ref.Ref<Skill.Skill>[],
  objects: Ref.Ref<Obj.Unknown>[],
  model: DXN.DXN,
) =>
  Effect.gen(function* () {
    const feed = yield* Database.load(chat.feed);
    const runtime = yield* Effect.context<Database.Service>();
    const binder = yield* EffectEx.acquireReleaseResource(() => new AiContext.Binder({ feed, runtime }));
    yield* Effect.promise(() => binder.bind({ skills: [...skills], objects: [...objects, Ref.make(chat)] }));
    if (!chat.session?.model) {
      Obj.update(chat, (chat) => {
        chat.session = { ...chat.session, model };
      });
    }
    return yield* AgentSessions.bindSession(chat);
  });

/**
 * Drives an agent session as a conversation with a simulated user: the first prompt carries
 * `opening`, and after every agent turn `reply` writes the user's next message, or ends the
 * conversation with `undefined`.
 */
export type Conversation<I> = {
  /** The user's first message, appended to the instructions. */
  opening: (input: I) => string;
  /** The user's next message given everything said so far, or `undefined` to end. */
  reply: (context: { input: I; transcript: readonly Scorer.Turn[] }) => Effect.Effect<string | undefined, unknown>;
  /** Upper bound on user messages, the opening included. */
  maxTurns: number;
};

export interface CreateEvalRunnerOptions<I, O> {
  /** The eval's title, which names each run's transcript (with the variant's name). */
  name?: string;
  instructions: string;
  input: Schema.Schema<I>;
  output: Schema.Schema<O>;
  /**
   * The skills bound to the run. A function is called per run: variants of one eval run
   * concurrently in one process, and a skill object added to one run's database cannot be added to
   * another's.
   */
  skills?: Ref.Ref<Skill.Skill>[] | (() => Ref.Ref<Skill.Skill>[]);
  model?: DXN.DXN;
  /**
   * Runs the agent's turns on an alternative engine (e.g. code mode) instead of DXOS's own
   * `AiSession`. The same knob as `model`, one level down: a variant can switch it per run, which
   * is how a matrix eval compares engines over one set of tasks.
   */
  makeTurnProducer?: MakeTurnProducer;
  /**
   * Runs every variant as an agent session rather than through `RunInstructions` (see
   * {@link runAgentSession}), so variants that differ only in their turn engine are otherwise run
   * identically. Implied by a `makeTurnProducer`, which `RunInstructions` would ignore.
   */
  agentSession?: boolean;
  /**
   * Runs the session as a multi-turn conversation (implies `agentSession`). The scorers read the
   * exchanged messages from `Scorer.Run`'s `transcript`.
   */
  conversation?: Conversation<I>;
  plugins?: Plugin.Plugin[];
  /**
   * Provisions a {@link Chat} on the session feed so planning and other chat-scoped tools work
   * (e.g. the planning skill's `update-tasks` resolves its plan via `Agent.currentSession`).
   */
  sessionChat?: boolean;
  /**
   * `'failure'` inverts the run's success semantics: an agent failure resolves the task as
   * `{ failed: true }` instead of rejecting, so a scorer can grade "failed as instructed" as a
   * pass. An unexpected success resolves as `{ failed: false }`, gradeable as a miss.
   * @default 'success'
   */
  expect?: 'success' | 'failure';
  /**
   * Milliseconds before the run is aborted. Raise this only for scenarios with more tool
   * round-trips than a typical single/couple-tool eval (e.g. a multi-step plan, or research across
   * several tools) — most evals should keep the default.
   * @default 60_000
   */
  timeout?: number;
  /**
   * Grade the state a session reached when it runs out of `timeout` or fails, rather than throwing:
   * the agent's output becomes an {@link AgentIncomplete} and the scorers still run. For a scenario
   * long enough that where it got to is worth knowing. Requires `scored`; a timed-out session is not
   * stopped, so the scorers then read a space the agent may still be writing to.
   */
  gradeIncomplete?: boolean;
  /**
   * Additional ECHO types the scenario's seed and scorers touch, registered with the harness client.
   */
  types?: Type.AnyEntity[];
  /**
   * Client config for the harness, for a scenario whose tools reach a service outside the process
   * (a sandbox, say). The EDGE URL defaults to preview, or `DX_EDGE_BASE_URL`.
   */
  config?: Config;
  /**
   * Keeps this run's space open past the task so the eval's own scorers can query it (see
   * {@link Scorer}), and returns `{ runId, agentOutput, durationMillis }` in place of the bare agent
   * output. The harness is disposed by the `afterAll` this runner registers, once every row of the
   * eval has been graded. Leave it unset for an eval graded from the agent's output alone.
   */
  scored?: boolean;
  /**
   * Seeds the space before the run (e.g. a Project the scenario operates on). Runs inside the
   * harness with `Database.Service` and the runtime's capability services provided (so a seed can
   * reach the client for the space itself); receives the run's `Instructions` object so seeded
   * entities can reference it (it is added to the DB after seeding). Returned `objects` are bound
   * into the session context alongside the instructions' own; a returned `chat` is used as the
   * session chat (taking precedence over `sessionChat`).
   */
  seed?: (context: {
    spaceId: SpaceId;
    instructions: Instructions.Instructions;
  }) => Effect.Effect<SeedResult, unknown, Database.Service | Capabilities.ProcessManagerRuntimeServices>;
}

/** Entities a {@link CreateEvalRunnerOptions.seed} hook contributes to the run. */
export type SeedResult = {
  objects?: Ref.Ref<Obj.Unknown>[];
  chat?: Ref.Ref<Agent.Session>;
  /**
   * What the app captures at submit time alongside the opening prompt (e.g. the user's selection in
   * the document they are viewing), delivered exactly as the chat delivers it. Agent sessions only.
   */
  context?: ChatRequest.Context;
};

export type VariantConfig =
  | undefined
  | {
      model?: DXN.DXN;
      makeTurnProducer?: MakeTurnProducer;
      /** The variant's display name, which names its transcript. */
      name?: string;
    };

/**
 * Creates an Evalite task that runs the assistant against Instructions and returns the agent's output.
 *
 * Model precedence: `variant.model` → `options.model` → `DEFAULT_MODEL`.
 *
 * The task creates a full Composer test harness via `createComposerTestApp` / `createDefaultPlugins`,
 * initializes an identity, then invokes `runInstructions` with the resolved model and the personal
 * space. All execution is wrapped in an Effect scope; errors are
 * propagated to the caller via `EffectEx.runAndForwardErrors`.
 *
 * Pass `scored: true` to keep the space open past the task (TESTING.md dimension G); the task then
 * returns `{ runId, agentOutput, durationMillis }` instead of the bare agent output, and the eval's
 * `Scorer.toEvalite` dimensions grade the real effect rather than the model's self-reported one.
 *
 * Pass `expect: 'failure'` for scenarios that assert the agent correctly fails; the task then
 * returns `{ failed: boolean }` instead of throwing, so a Scorer can grade "failed as instructed".
 * Only a failure of the agent's own `RunInstructions` invocation counts as `{ failed: true }` — a
 * harness setup/disposal problem or other infrastructure failure still throws, since neither is
 * evidence the agent behaved as instructed.
 *
 * The run is aborted after `timeout` (default 60s, see {@link CreateEvalRunnerOptions.timeout}) —
 * evalite has no per-scenario timeout of its own, so this is what keeps a hung/slow scenario from
 * eating vitest's shared `testTimeout` budget. A timeout always throws, even under
 * `expect: 'failure'` (it is not evidence the agent "failed as instructed").
 */
export function createEvalRunner<I, O>(
  options: CreateEvalRunnerOptions<I, O> & { expect: 'failure' },
): Evalite.Task<I, { failed: boolean }, VariantConfig>;
export function createEvalRunner<I, O>(
  options: CreateEvalRunnerOptions<I, O> & { scored: true },
): Evalite.Task<I, { runId: string; agentOutput: O | AgentIncomplete; durationMillis: number }, VariantConfig>;
export function createEvalRunner<I, O>(options: CreateEvalRunnerOptions<I, O>): Evalite.Task<I, O, VariantConfig>;
export function createEvalRunner<I, O>(
  options: CreateEvalRunnerOptions<I, O>,
): Evalite.Task<
  I,
  O | { runId: string; agentOutput: O | AgentIncomplete; durationMillis: number } | { failed: boolean },
  VariantConfig
> {
  // The harnesses this eval's rows left open, by run id. Registered at collection time on the file's
  // suite: evalite grades a row inside that row's own test, so a harness can only go once every row
  // of this eval has been scored.
  const open = new Map<string, () => Promise<void>>();
  afterAll(async () => {
    const disposals = [...open.entries()];
    open.clear();
    // Every session is closed, and every harness disposed, before any failure is reported: one
    // harness that will not go must not strand the rest of the file's.
    for (const [runId] of disposals) {
      Scorer.closeSession(runId);
    }
    const results = await Promise.allSettled(disposals.map(([, dispose]) => dispose()));
    const failures = results.filter((result) => result.status === 'rejected');
    if (failures.length > 0) {
      throw new AggregateError(
        failures.map((failure) => failure.reason),
        `Failed to dispose ${failures.length} of ${disposals.length} eval harnesses.`,
      );
    }
  });

  const execute = async (
    input: I,
    variant: VariantConfig,
    record: (call: AiUsage.Call) => void,
    calls: readonly AiUsage.Call[],
  ) => {
    const model = variant?.model ?? options.model ?? DEFAULT_MODEL;
    const makeTurnProducer = variant?.makeTurnProducer ?? options.makeTurnProducer;
    const timeoutMillis = options.timeout ?? DEFAULT_EVAL_TIMEOUT_MILLIS;
    const gradeIncomplete = options.gradeIncomplete === true && options.scored === true;

    const instructions = Instructions.make({
      text: options.instructions,
      skills: (typeof options.skills === 'function' ? options.skills() : options.skills) ?? getDefaultSkills(),
    });

    const runId = `${nextRunId++}`;

    // Scoped for the ungraded path's finalizer; a scored run's harness is not on this scope.
    const run = Effect.scoped(
      Effect.gen(function* () {
        const harness = yield* Effect.promise(async () =>
          Harness.createComposerTestApp({
            plugins: await createDefaultPlugins({ ...options, model, makeTurnProducer, record }),
          }),
        );
        // The scope owns the harness until a session that outlives this effect takes it over, so a
        // run that fails before it has anything to grade releases its harness now rather than
        // holding it — and the whole eval's memory — until the file ends.
        let handedOver = false;
        yield* Effect.addFinalizer(() => (handedOver ? Effect.void : Effect.promise(() => harness.dispose())));

        const { defaultSpace } = yield* Effect.promise(() =>
          EffectEx.runAndForwardErrors(initializeIdentity(harness.get(ClientCapabilities.Client))),
        );

        let seeded: SeedResult = {};
        const seedFn = options.seed;
        if (seedFn) {
          seeded = yield* Effect.promise(() =>
            harness.runPromise(
              seedFn({ spaceId: defaultSpace.id, instructions }).pipe(
                Effect.provide(ServiceBroker.provide({ space: defaultSpace.id }, Database.Service)),
              ),
            ),
          );
          if (seeded.objects?.length) {
            const objects = seeded.objects;
            Obj.update(instructions, (instructions) => {
              instructions.objects ??= [];
              instructions.objects.push(...objects);
            });
          }
        }

        const asSession =
          options.agentSession === true || makeTurnProducer !== undefined || options.conversation !== undefined;
        // Filled as the session runs, so a timed-out conversation is still graded on what was said.
        const transcript: Scorer.Turn[] = [];
        // A misconfigured eval, not an agent that failed: raised outside the step, so `expect: 'failure'` cannot pass it.
        if (seeded.context !== undefined && !asSession) {
          return yield* Effect.die(
            new Error('A seeded request context needs an agent session (`agentSession: true`).'),
          );
        }
        const agentStep = Effect.tryPromise({
          try: (): Promise<O> =>
            asSession
              ? runAgentSession(
                  harness,
                  instructions,
                  model,
                  defaultSpace.id,
                  input,
                  seeded.chat,
                  options.conversation,
                  transcript,
                  seeded.context,
                ).then((reply) => {
                  // The reply is free text, so only a scenario whose output admits a string can run this way.
                  if (!Schema.is(options.output)(reply)) {
                    throw new Error(`Agent reply does not match the eval's output schema: ${String(reply)}`);
                  }
                  return reply;
                })
              : runInstructions(harness, instructions, model, defaultSpace.id, input, options.sessionChat, seeded.chat),
          catch: (cause) => new AgentRunFailure({ cause }),
        });
        if (!options.scored) {
          return yield* agentStep;
        }

        // The session's wall clock, for a scorer that wants the work done soon as well as done.
        const startedAt = Date.now();
        const agentOutput: O | AgentIncomplete = gradeIncomplete
          ? yield* agentStep.pipe(
              Effect.timeoutOrElse({
                duration: timeoutMillis,
                orElse: () => Effect.succeed<AgentIncomplete>({ timedOut: true, millis: timeoutMillis }),
              }),
              Effect.catch((failure) =>
                Effect.succeed<AgentIncomplete>({ failed: true, error: describeCause(failure.cause) }),
              ),
            )
          : yield* agentStep;
        const durationMillis = Date.now() - startedAt;

        // What a scorer runs against: the space and its trace feed, the runtime's operations, and
        // what this run reports about itself.
        const space = ServiceBroker.provide({ space: defaultSpace.id }, Database.Service, FeedTraceSink.FeedTraceSink);
        const provideRun = Scorer.sessionServices({ durationMillis, transcript, modelCalls: calls });

        // Graded one dimension at a time: `Scorer.shared` memoizes a completed exit, so two
        // dimensions naming one query must not be in flight together.
        let queued: Promise<unknown> = Promise.resolve();
        Scorer.openSession(runId, {
          grade: (scorer) => {
            const graded = queued.then(() =>
              harness.runPromise(provideRun(Effect.exit(scorer.score)).pipe(Effect.provide(space))),
            );
            queued = graded.catch(() => undefined);
            return graded;
          },
        });
        open.set(runId, () => harness.dispose());
        handedOver = true;
        return { runId, agentOutput, durationMillis };
      }),
    );

    // A graded timeout fires inside; the outer net then only has to clear the grading itself.
    const netMillis = gradeIncomplete ? timeoutMillis + GRADE_GRACE_MILLIS : timeoutMillis;
    const timedRun = run.pipe(
      Effect.timeoutOrElse({
        duration: netMillis,
        orElse: () => new EvalTimeoutError({ millis: netMillis }),
      }),
    );

    if (options.expect !== 'failure') {
      return EffectEx.runAndForwardErrors(timedRun);
    }

    const exit = await Effect.runPromiseExit(timedRun);
    if (Exit.isSuccess(exit)) {
      return { failed: false };
    }

    // Only a failure of the agent's own RunInstructions invocation counts as "failed as
    // instructed" — a timeout, harness setup/disposal problem, or other infrastructure failure
    // means the run never got far enough to demonstrate anything, so it must propagate as a real
    // error instead of being silently scored as a pass.
    if (Option.exists(Cause.findErrorOption(exit.cause), (error) => error instanceof AgentRunFailure)) {
      return { failed: true };
    }
    return EffectEx.unwrapExit(exit);
  };

  return async (input: I, variant: VariantConfig) => {
    const calls: AiUsage.Call[] = [];
    const experiment = Observe.experiment();
    const run = Observe.start(experiment);
    const record = (call: AiUsage.Call) => {
      calls.push(call);
      run.generation(call);
    };
    // The running test's name carries the eval's and the variant's, so it names the transcript.
    // Named from the options, not the running test: evalite runs variants concurrently, and vitest's
    // global `expect` state then names whichever test touched it last. The sequence keeps names apart.
    const name = [options.name ?? 'eval', variant?.name, `#${nextTranscript++}`].filter(Boolean).join(' — ');
    let outcome: Transcript.Outcome = { error: new Error('The run did not finish.') };
    try {
      const output = await execute(input, variant, record, calls);
      outcome = { output };
      return output;
    } catch (error) {
      outcome = { error };
      throw error;
    } finally {
      Usage.report(calls, { traceId: run.traceId, experimentId: experiment.id, experimentName: experiment.name });
      await run.finish();
      // A transcript that cannot be written must not fail a run that has already been graded.
      await Transcript.write({ name, calls, outcome }).catch((error) => log.warn('transcript not written', { error }));
    }
  };
}
