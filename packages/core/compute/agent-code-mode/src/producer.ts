//
// Copyright 2026 DXOS.org
//

import * as Tool from 'effect/ai/Tool';
import * as Context from 'effect/Context';
import type * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Record from 'effect/Record';

import { OpaqueToolkit, type ToolExecutionService, type ToolResolverService, callTool } from '@dxos/ai';
import {
  AiAssistantError,
  AiRequest,
  AiSession,
  type MakeTurnProducer,
  ThreadToolkit,
  TrajectoryStore,
  type TurnBindings,
  type TurnProducer,
  type TurnRequest,
  createToolkit,
  formatBindingChanges,
  formatSystemPrompt,
  getOperationFromTool,
} from '@dxos/assistant';
import * as Documentation from '@dxos/assistant-toolkit/Documentation';
import * as SkillManagerSkill from '@dxos/assistant-toolkit/SkillManagerSkill';
import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as ScriptHost from '@dxos/compute/ScriptHost';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { Database, Obj, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { type ContentBlock, Message } from '@dxos/types';

import { EffectDialect } from './dialect-effect.ts';
import type { Dialect, LookupOperation, SandboxOperation } from './Dialect.ts';
import { type CallLabel, EVAL_TOOL_NAME, labelEvalCall, labelEvaluation, makeEvalToolkit } from './eval-tool.ts';
import type * as Runner from './Runner.ts';
import * as Sandbox from './Sandbox.ts';
import * as WorkerSandbox from './WorkerSandbox.ts';
import * as WorkerSandboxWorkerd from './WorkerSandboxWorkerd.ts';

/**
 * Calls without tools that a capped request makes for its answer: one ends unanswered when the model still calls a tool
 * or the provider pauses, and a bound keeps a model that never stops calling from holding the request open.
 */
const FINAL_ANSWER_CALLS = 3;

/** How a code-mode producer is configured; every field has a default, so `{}` is a working producer. */
export type CodeModeOptions = {
  /**
   * What the model writes and what it writes it against.
   * @default the sandbox's `defaultDialect`, else EffectDialect
   */
  dialect?: Dialect;

  /**
   * Where the model's code runs.
   * @default Sandbox.layerAsyncFunction's implementation — in this process, in this thread.
   */
  sandbox?: Sandbox.Sandbox;

  /** Abandons an evaluation that has not finished in this long (see the note in `Sandbox`). */
  timeout?: Duration.Input;

  /** Guidance appended to the dialect's instructions. */
  system?: string;

  /** Characters of printed output returned from one eval call before it is truncated. */
  maxOutput?: number;

  /**
   * Cap on the model/tool turns of a single turn request. A code-mode agent's loop is driven entirely by what its own
   * code printed; past the cap the model gets calls without tools to write its answer.
   * @default no cap
   */
  maxTurns?: number;
};

/**
 * Runs each turn in "code mode": the model carries ONE tool of its own, `eval`, and reaches the workspace by
 * writing code rather than by calling a tool per action. Operations bound by the conversation's
 * skills are not projected as tools at all — they are functions the code calls, so a task spanning
 * several of them costs one turn instead of one turn each.
 *
 * Substituted for {@link makeAiSessionTurnProducer} through `SessionProcessOptions.makeTurnProducer`;
 * the process's queue, alarms, redelivery and hydration are untouched.
 */
export const makeCodeModeTurnProducer =
  (options: CodeModeOptions = {}): MakeTurnProducer =>
  ({ feed, runtime, instructions, defaultSkills }) =>
    EffectEx.acquireReleaseResource(() => new AiSession.Session({ feed, runtime, instructions, defaultSkills })).pipe(
      Effect.map((session): TurnProducer => ({
        runTurn: (params) => runCodeModeTurn({ session, feed, instructions, params, options }),
        getSkills: () => session.context.getSkills(),
      })),
    );

type RunTurnOptions = {
  session: AiSession.Session;
  feed: Parameters<MakeTurnProducer>[0]['feed'];
  instructions: Parameters<MakeTurnProducer>[0]['instructions'];
  params: TurnRequest;
  options: CodeModeOptions;
};

/**
 * The turn loop, driven directly rather than through `Session.createRequest`: the whole point is a
 * toolkit that does NOT contain the skills' tools, which `createRequest` always builds from them.
 */
const runCodeModeTurn = ({
  session,
  feed,
  instructions,
  params,
  options,
}: RunTurnOptions): Effect.Effect<Message.Message[], AiRequest.RunError, AiRequest.RunRequirements> =>
  Effect.gen(function* () {
    // Resolved from the environment when a host provided one, so an out-of-process sandbox can be
    // installed as a layer without every caller passing it; a host that only keeps isolates (EDGE, for a
    // plugin bundle) gets a sandbox over them, and the in-process one is the fallback.
    const scriptHost = yield* Effect.serviceOption(ScriptHost.Service);
    const sandbox =
      options.sandbox ??
      Option.getOrElse(yield* Effect.serviceOption(Sandbox.Service), () =>
        Option.match(scriptHost, {
          onNone: () => Sandbox.inProcess,
          onSome: ({ runScript, refresh }) =>
            WorkerSandbox.make({ spawn: WorkerSandboxWorkerd.remote(runScript), refresh }),
        }),
      );
    const dialect = options.dialect ?? sandbox.defaultDialect ?? EffectDialect;

    // The turn's own services, not the producer's database-only runtime: the sandbox runs the
    // model's effects, and `Operation.invoke` resolves its handler through `Operation.Service`.
    const services = yield* Effect.context<Database.Service | Operation.Service>();
    // Each `eval` call runs as a child process of the turn's, so the turn must be running as one.
    const manager = yield* Effect.serviceOption(Process.ManagerService).pipe(
      Effect.flatMap(
        Option.match({
          onNone: () =>
            Effect.die(new Error('Code mode runs each eval call as a process: the turn has no process manager.')),
          onSome: Effect.succeed,
        }),
      ),
    );
    const runtime = Context.add(services, Process.ManagerService, manager);

    // The dialect's own skill is stated in every turn, and registered so `search` finds and `read` reads its resources.
    const own = dialect.skill?.();
    if (own !== undefined) {
      const { db } = yield* Database.Service;
      if (db.registry.getByURI(Skill.registryURI(Skill.getKey(own))) === undefined) {
        db.registry.add(Skill.registryEntities(own));
      }
    }

    // A turn in a thread (a light thread or a fork) sees that thread's prompt, not main's.
    const history =
      params.thread === undefined
        ? yield* Effect.promise(() => session.getHistory())
        : yield* TrajectoryStore.history(feed, params.thread);
    // The turn records the prompt itself (consuming a queued one), so the request's copy of it is not appended again.
    const prompt = Message.make({
      sender: { role: 'user', ...params.sender },
      blocks: typeof params.prompt === 'string' ? [{ _tag: 'text', text: params.prompt }] : [...params.prompt],
    });
    const promptId = params.source && 'message' in params.source ? params.source.message : prompt.id;
    return yield* TrajectoryStore.turn(
      feed,
      { prompt, source: params.source, model: params.model, thread: params.thread },
      (append, turnThread) =>
        Effect.gen(function* () {
          // Prompts taken up while the turn runs, which are on the feed already.
          const steered = new Set<string>();
          // The harness's tools and those for the threads beside this one, which stay tools rather than operations the
          // code calls: the turn's mode allows or refuses each call by name.
          const { db } = yield* Database.Service;
          const ownTools = [
            ...(params.toolkit ? [params.toolkit] : []),
            ...(params.thread !== undefined || params.delegation
              ? [ThreadToolkit.make(feed, turnThread, db, { delegate: params.delegation })]
              : []),
          ];
          const harnessToolkit = ownTools.length > 0 ? OpaqueToolkit.merge(...ownTools) : undefined;
          // Rebound each turn below, since a skill enabled mid-request changes what the operations are.
          let labelCall = labelEvalCall([]);
          let labelRun = labelEvaluation([]);
          const evaluations = makeEvaluationLog();
          // A summary says everything again, so the notes for a turn that only began are left out after one.
          let compacted = false;
          const request = new AiRequest.Request({
            toolGate: params.toolGate,
            afterSummary: params.notes
              ? Effect.suspend(() => {
                  compacted = true;
                  return params.notes?.('compacted') ?? Effect.succeed([]);
                }).pipe(Effect.provide(runtime))
              : undefined,
            onOutput: (message) =>
              message.id === promptId
                ? Effect.void
                : append([annotateEvalBlocks(message, labelCall, labelRun, evaluations)], { steered }).pipe(
                    Effect.provide(runtime),
                  ),
          });

          yield* request.begin({
            history,
            skills: session.context.getSkills(),
            objects: session.context.getObjects(),
            instructions,
            prompt: params.prompt,
            promptId,
            sender: params.sender,
            system: params.system,
          });

          if (params.notes && !compacted) {
            for (const note of yield* params.notes('began')) {
              yield* request.submitNotice(note);
            }
          }

          // The system prompt the turn started with, kept for every model call of the turn: a skill, operation or
          // object bound mid-turn is announced in the conversation instead, since a changed system prompt discards the
          // whole prompt cache. The next turn's system prompt includes it as usual.
          let turnSystem: (TurnBindings & { operations: ReadonlySet<string>; text: string }) | undefined;

          const maxTurns = options.maxTurns ?? Number.POSITIVE_INFINITY;
          // Each iteration is scoped so the MCP connections it opens close before the next opens its own.
          const runIteration = (turn: number) =>
            Effect.gen(function* () {
              yield* Effect.promise(() => session.context.sync());
              evaluations.clear();
              const skills = session.context.getSkills();
              // An MCP tool has no operation behind it, so it reaches the code as a call the dialect binds by name.
              const mcps = yield* AiSession.connectMcpServers(
                params.mcpServers ? yield* AiSession.readMcpServers(params.mcpServers) : [],
              );
              // The prompt states the Skill Manager's lookups and the enabled skills, with their operations; the model
              // looks up every other skill, operation and type through the lookups. A bound Skill Manager is stated as
              // its code-mode form, since its own instructions list every skill, but its operations stay callable.
              const lookups = SkillManagerSkill.makeForCodeMode({
                sameProgram: dialect.lookupOperations === true,
                search: dialect.skill !== undefined,
              });
              const stated = [SkillManagerSkill.key, ...(own ? [Skill.getKey(own)] : [])];
              const enabled = skills.filter(
                (skill) => !stated.includes(Obj.getMeta(skill).key?.replace(/^dxn:/, '') ?? ''),
              );
              const callable = ({ definition }: SandboxOperation) =>
                !dialect.database || !definition || !Operation.isHiddenInCodeMode(definition);
              const operations = (yield* projectOperations([lookups, ...skills], mcps)).filter(callable);
              labelCall = labelEvalCall(operations);
              labelRun = labelEvaluation(operations);
              // The services `projectOperations` builds a toolkit against, held so a lookup made from the sandbox runs on them.
              const projection = yield* Effect.context<ProjectionServices>();
              // Re-reads the conversation's skills, so code that enabled one calls its operations in the same program.
              const lookupOperation: LookupOperation = (key) =>
                Effect.gen(function* () {
                  yield* Effect.promise(() => session.context.sync());
                  const current = yield* projectOperations([lookups, ...session.context.getSkills()]);
                  const wanted = key.replace(/^dxn:/, '');
                  return current
                    .filter(callable)
                    .find(({ definition }) => definition && String(definition.meta.key).replace(/^dxn:/, '') === wanted)
                    ?.definition;
                }).pipe(Effect.orDie, Effect.provideContext(projection));
              const evalOptions = {
                dialect,
                sandbox,
                runtime,
                operations,
                lookupOperation,
                skills: skills.map(Documentation.keyOf),
                enabledSkills: Effect.promise(() => session.context.sync()).pipe(
                  Effect.map(() => session.context.getSkills().map(Documentation.keyOf)),
                ),
                maxOutput: options.maxOutput,
                timeout: options.timeout,
                onEvaluated: evaluations.add,
              };
              const evalToolkit = makeEvalToolkit(evalOptions);
              const toolkit = harnessToolkit ? OpaqueToolkit.merge(evalToolkit, harnessToolkit) : evalToolkit;
              const objects = session.context.getObjects();
              const operationNames = new Set(operations.map((operation) => operation.name));
              if (turnSystem === undefined) {
                const read = dialect.skillInstructions;
                const inlined = read ? yield* inlineWithinBudget(enabled) : enabled;
                const text = yield* formatSystemPrompt({
                  system: [
                    dialect.instructions({ operations }),
                    harnessToolkit ? renderHarnessTools(harnessToolkit) : undefined,
                    read ? renderSkillIndex(enabled, inlined, read) : undefined,
                    options.system,
                    params.system,
                  ]
                    .filter(isPresent)
                    .join('\n\n'),
                  skills: [...(own ? [own] : []), lookups, ...inlined],
                  objects,
                  instructions,
                }).pipe(Effect.orDie);
                turnSystem = { skills: enabled, objects, operations: operationNames, text };
              } else {
                // The lookups are made afresh each iteration, so only the enabled skills are compared.
                const changes = yield* formatBindingChanges(turnSystem, { skills: enabled, objects }).pipe(
                  Effect.orDie,
                );
                const known = turnSystem.operations;
                const added = operations.filter((operation) => !known.has(operation.name));
                if (added.length > 0) {
                  changes.push(
                    `Operations available in this turn, in addition to those above:\n\n${dialect.operations(added)}`,
                  );
                }
                // E.g. an MCP server that failed to load on this iteration: its tools are no longer bound.
                const removed = [...known].filter((name) => !operationNames.has(name));
                if (removed.length > 0) {
                  changes.push(
                    `Operations no longer available in this turn; do not call them: ${removed.map((name) => `\`${name}\``).join(', ')}.`,
                  );
                }
                if (changes.length > 0) {
                  yield* request.submitNotice(changes.join('\n\n'));
                }
                turnSystem = { skills: enabled, objects, operations: operationNames, text: turnSystem.text };
              }

              const { done, finishReason } = yield* request.runAgentTurn({
                system: turnSystem.text,
                toolkit,
              });
              if (done) {
                return 'done' as const;
              }
              // Checked before the pause branch below: a provider that keeps pausing would otherwise
              // re-issue the request forever, since a paused turn skips the rest of the loop.
              if (turn + 1 >= maxTurns) {
                // The calls just made get their results first, so the answer can report them; then one call with no
                // tools, since a request that ends on a call leaves the person who asked with no answer at all.
                if (finishReason !== 'pause') {
                  yield* request.runTools({ toolkit });
                }
                yield* request.submitNotice(
                  `You have used all ${maxTurns} turns of this request, so you can no longer run code. ` +
                    'Write your answer now: what you did, what failed, and what is left.',
                );
                for (let call = 1; ; call++) {
                  const final = yield* request.runAgentTurn({ system: turnSystem.text, toolkit: OpaqueToolkit.empty });
                  if (final.done) {
                    return 'done' as const;
                  }
                  if (call >= FINAL_ANSWER_CALLS) {
                    return yield* Effect.fail(
                      new AiAssistantError({
                        message: `The model wrote no answer in ${FINAL_ANSWER_CALLS} calls after the request stopped running code.`,
                      }),
                    );
                  }
                  // A call to a tool it no longer has gets an error result, since the provider rejects a call left unanswered.
                  if (final.finishReason !== 'pause') {
                    yield* request.runTools({ toolkit: OpaqueToolkit.empty });
                  }
                }
              }
              // A paused server-tool turn resumes with another request and no local tool execution.
              if (finishReason === 'pause') {
                return 'continue' as const;
              }
              yield* request.runTools({ toolkit });
              for (const message of params.steer ? yield* params.steer : []) {
                // A read that trails the consume returns the prompt again.
                if (steered.has(message.id)) {
                  continue;
                }
                steered.add(message.id);
                yield* request.submitPrompt(message);
              }
              return 'continue' as const;
            }).pipe(Effect.scoped);

          for (let turn = 0; (yield* runIteration(turn)) !== 'done'; turn++) {}

          return [...request.pending];
        }),
    );
  }).pipe(
    // What `AiSession.createRequest` provides around its own turn: an operation invoked from the
    // sandbox is part of this conversation, the same as one invoked as a tool.
    Effect.provide(Operation.withInvocationOptions({ conversation: Obj.getURI(feed) })),
    Effect.withSpan('CodeMode.runTurn'),
  );

/** Says which tools the turn has beside `eval`, since the dialect tells the model that `eval` is its one tool. */
const renderHarnessTools = (toolkit: OpaqueToolkit.OpaqueToolkit): string | undefined => {
  const names = Record.keys(toolkit.toolkit.tools);
  return names.length === 0
    ? undefined
    : `Beside \`${EVAL_TOOL_NAME}\` you have these tools: ${names.map((name) => `\`${name}\``).join(', ')}. ` +
        `Call them directly, as tools; code run by \`${EVAL_TOOL_NAME}\` cannot call them.`;
};

/** What {@link projectOperations} builds its toolkit against. */
type ProjectionServices = ToolResolverService | ToolExecutionService;

/**
 * The request's evaluations by the `eval` call each answered, so a result written to the feed takes the operations
 * its own call ran. An evaluation whose result is never written (the call was interrupted) is dropped when the next
 * iteration starts.
 */
const makeEvaluationLog = () => {
  const byCall = new Map<string, Runner.Evaluation>();
  return {
    add: (evaluation: Runner.Evaluation): void => {
      if (evaluation.toolCallId !== undefined) {
        byCall.set(evaluation.toolCallId, evaluation);
      }
    },
    take: (block: ContentBlock.ToolResult): Runner.Evaluation | undefined => {
      const evaluation = byCall.get(block.toolCallId);
      byCall.delete(block.toolCallId);
      return evaluation;
    },
    clear: (): void => byCall.clear(),
  };
};

/**
 * What an `eval` block is annotated with: a call's label, or what a result's evaluation ran — its operations, and its
 * label once the services it called are known.
 */
type EvalAnnotation = CallLabel | Pick<ContentBlock.ToolResult, 'invocations' | 'displayName'>;

/**
 * Annotates the message's `eval` blocks before it reaches the feed, which is what the thread renders and what a
 * hook reads: a call is labelled after the operations its code names, and a result records the operations its code
 * actually ran — every code-mode call is an eval, and these are the only things that tell them apart.
 */
const annotateEvalBlocks = (
  message: Message.Message,
  labelCall: (block: ContentBlock.ToolCall) => CallLabel | undefined,
  labelRun: (evaluation: Runner.Evaluation) => CallLabel | undefined,
  evaluations: ReturnType<typeof makeEvaluationLog>,
): Message.Message => {
  const annotations = message.blocks.map((block): EvalAnnotation | undefined => {
    if (block._tag === 'toolCall' && block.name === EVAL_TOOL_NAME) {
      return labelCall(block);
    }
    if (block._tag === 'toolResult' && block.name === EVAL_TOOL_NAME) {
      const evaluation = evaluations.take(block);
      const invocations = evaluation?.invocations ?? [];
      // Only where it names services: otherwise it says what the call's own label already does.
      const label = evaluation?.services?.length ? labelRun(evaluation)?.displayName : undefined;
      return invocations.length > 0 || label !== undefined
        ? {
            ...(invocations.length > 0 ? { invocations: [...invocations] } : {}),
            ...(label !== undefined ? { displayName: label } : {}),
          }
        : undefined;
    }
    return undefined;
  });
  if (annotations.some((annotation) => annotation !== undefined)) {
    Obj.update(message, (message) => {
      message.blocks.forEach((block, index) => {
        const annotation = annotations[index];
        if (annotation !== undefined) {
          Object.assign(block, annotation);
        }
      });
    });
  }
  return message;
};

/**
 * The operation a tool invokes, when one backs it.
 *
 * Absent for a provider-defined or MCP tool, which carries no annotation context — and on which
 * `getOperationFromTool` throws rather than returning `None`, so the throw is contained here.
 */
const operationBehind = (tool: Tool.Any): Operation.Definition.Any | undefined => {
  try {
    return Option.getOrUndefined(getOperationFromTool(tool));
  } catch {
    return undefined;
  }
};

/**
 * Projects the skills' tools, and those of the turn's MCP servers, into callable operations. Resolution goes through the ordinary toolkit
 * path, so an operation reachable in code mode is exactly the one a tool-calling agent would reach —
 * same registry, same handlers, same invocation options.
 */
export const projectOperations = Effect.fnUntraced(function* (
  skills: readonly Skill.Skill[],
  opaqueToolkits: readonly OpaqueToolkit.OpaqueToolkit[] = [],
) {
  const skillToolkit = yield* createToolkit({ skills, opaqueToolkits });
  const handlers = yield* skillToolkit.handlers;
  return Record.toEntries(skillToolkit.toolkit.tools).map(([name, tool]): SandboxOperation => ({
    name,
    description: tool.description,
    parameters: Tool.getJsonSchema(tool),
    // Carried so a dialect can hand the model the operation itself rather than a wrapper around it.
    definition: operationBehind(tool),
    // A failed operation raises in the sandbox — as a rejected promise or a failed effect,
    // depending on the dialect — since `toolResultValue` throws whatever the tool reported.
    invoke: (input: unknown) =>
      callTool(handlers, {
        _tag: 'toolCall',
        toolCallId: `code-mode-${name}`,
        name,
        input: toToolInput(input),
        providerExecuted: false,
      }).pipe(Effect.map(toolResultValue), Effect.orDie),
  }));
});

/**
 * An operation's input as its tool takes it. A `ref(obj)` the code passes becomes the object's URI: a tool's reference
 * field decodes a URI string, and a ref would otherwise serialize to `{"/": uri}`, which it rejects.
 */
export const toToolInput = (input: unknown): string =>
  JSON.stringify(input ?? {}, function (this: { readonly [key: string]: unknown }, key: string, value: unknown) {
    const original = this[key];
    return Ref.isRef(original) ? String(original.uri) : value;
  });

/** What an operation call resolves to: the operation's result, or a throw carrying its error. */
const toolResultValue = (result: ContentBlock.ToolResult): unknown => {
  if (result.error !== undefined) {
    throw new Error(result.error);
  }
  return typeof result.result === 'string' ? tryParseJson(result.result) : result.result;
};

const tryParseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

const isPresent = (value: string | undefined): value is string => value !== undefined && value.length > 0;

/** A skill's key, as `Dialect.skillInstructions` takes it. */
const skillKey = (skill: Skill.Skill): string => (Obj.getMeta(skill).key ?? skill.id).replace(/^dxn:/, '');

/**
 * The enabled skills by name and purpose, with the code that reads each one's instructions: a skill's instructions run
 * to thousands of tokens that a turn outside its area never reads.
 */
/**
 * How many characters of enabled skills' instructions the prompt states outright. Every eval run of a pipeline build
 * spent its first calls reading the instructions of the one or two skills it was given, so those are stated; past
 * the budget a skill is only named, which keeps a conversation with many skills enabled from a prompt of all of them.
 */
export const INLINE_INSTRUCTIONS_BUDGET = 24_000;

/** The enabled skills whose instructions fit the budget, in order, skipping any that would overflow it. */
export const inlineWithinBudget = (skills: readonly Skill.Skill[], budget = INLINE_INSTRUCTIONS_BUDGET) =>
  Effect.gen(function* () {
    const inlined: Skill.Skill[] = [];
    let remaining = budget;
    for (const skill of skills) {
      const text = yield* Template.processTemplate(skill.instructions).pipe(Effect.orElseSucceed(() => undefined));
      if (text !== undefined && text.length <= remaining) {
        inlined.push(skill);
        remaining -= text.length;
      }
    }
    return inlined;
  });

const renderSkillIndex = (
  skills: readonly Skill.Skill[],
  inlined: readonly Skill.Skill[],
  read: (key: string) => string,
): string | undefined => {
  const named = skills.filter((skill) => !inlined.includes(skill));
  if (skills.length === 0) {
    return undefined;
  }
  return [
    '## Enabled skills',
    '',
    ...(inlined.length > 0
      ? [
          `The instructions of ${inlined.map((skill) => `**${skill.name}** (\`${skillKey(skill)}\`)`).join(', ')} are under ` +
            '"Skills Definitions" below; do not read them again. Read a resource they name with ' +
            '`yield* read(skill, resource)`.',
          '',
        ]
      : []),
    ...(named.length > 0
      ? [
          "These skills' instructions are not in this prompt. Before working in a skill's area, read the parts you " +
            'need: `search(words)` finds them, or read them whole (output is cut at 8,000 characters):',
          '',
          ...named.map(
            (skill) =>
              `- **${skill.name}**${skill.description ? ` — ${skill.description}` : ''}: \`${read(skillKey(skill))}\``,
          ),
        ]
      : []),
  ].join('\n');
};
