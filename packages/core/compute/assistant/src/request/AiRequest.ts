//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as AiError from 'effect/ai/AiError';
import * as LanguageModel from 'effect/ai/LanguageModel';
import type * as Tool from 'effect/ai/Tool';
import type * as Toolkit from 'effect/ai/Toolkit';
import * as Array from 'effect/Array';
import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import { pipe } from 'effect/Function';
import * as Option from 'effect/Option';
import * as Result from 'effect/Result';
import * as Schedule from 'effect/Schedule';
import * as Semaphore from 'effect/Semaphore';
import * as Stream from 'effect/Stream';

import {
  AiParser,
  AiPreprocessor,
  AiSummarizer,
  type AiToolNotFoundError,
  Model,
  type OpaqueToolkit,
  type PromptPreprocessingError,
  type ToolExecutionService,
  type ToolResolverService,
  callTool,
  withoutToolCallParsing,
} from '@dxos/ai';
import type * as Instructions from '@dxos/compute/Instructions';
import * as Operation from '@dxos/compute/Operation';
import * as Reducer from '@dxos/compute/Reducer';
import type * as Skill from '@dxos/compute/Skill';
import * as Trace from '@dxos/compute/Trace';
import { Database, Obj, Registry } from '@dxos/echo';
import { log } from '@dxos/log';
import { ContentBlock, Message } from '@dxos/types';
import { markWork } from '@dxos/util';

import { getOperationFromTool } from '../tool-runtime/services.ts';
import { type AiAssistantError } from '../util/index.ts';
import {
  COMPACT_AT,
  COMPACT_TO,
  type CompactionStore,
  KEEP_NEWEST,
  MIN_RANGE,
  type PlanItem,
  planCompaction,
} from './compaction.ts';
import { formatSystemPrompt, formatUserPrompt } from './format.ts';
import { GenerationObserver } from './observer.ts';

/**
 * Turns a model call carries whole, counting the one in progress: it and the four before keep their tool calls and
 * results, so the agent can still build on what it just did; older turns keep only what was said.
 */
const FULL_TURNS = 5;

export { COMPACT_AT, type CompactionStore } from './compaction.ts';

export type RunError = AiError.AiError | PromptPreprocessingError | AiToolNotFoundError | AiAssistantError;

/**
 * An {@link AiError.AiError} raised because the model called a tool the toolkit does not contain.
 * Narrowed with a guard rather than a cast: the recovery reads the reason's fields.
 */
type ToolNotFoundError = AiError.AiError & { readonly reason: AiError.ToolNotFoundError };

const isToolNotFound = (error: unknown): error is ToolNotFoundError =>
  AiError.isAiError(error) && error.reason._tag === 'ToolNotFoundError';

/**
 * How many turns of one request may be spent reporting unresolvable tool calls. A model that keeps
 * calling the same absent tool would otherwise loop until the token budget is gone; past this the
 * error is raised, so a persistent fault still surfaces.
 */
const MAX_UNRESOLVED_TOOL_TURNS = 2;

/**
 * An {@link AiError.AiError} the provider raised while authenticating the request.
 * Narrowed with a guard rather than a cast: the retry predicate reads the reason's `kind`.
 */
type AuthenticationError = AiError.AiError & { readonly reason: AiError.AuthenticationError };

const isAuthenticationError = (error: unknown): error is AuthenticationError =>
  AiError.isAiError(error) && error.reason._tag === 'AuthenticationError';

/**
 * Whether the provider rejected the request for permissions that have not yet propagated to the
 * key. Unlike the other authentication kinds (a missing, expired, or invalid key, which need a
 * credential change and never recover on their own), this one clears by itself, so it is the only
 * one worth re-issuing — `AuthenticationError.isRetryable` is `false` for all of them.
 */
const isInsufficientPermissions = (error: unknown): boolean =>
  isAuthenticationError(error) && error.reason.kind === 'InsufficientPermissions';

/** Attempts spent re-issuing a request rejected for insufficient permissions, beyond the first. */
const INSUFFICIENT_PERMISSIONS_RETRIES = 10;

/** Spaced rather than exponential: a propagation delay is bounded, and ten backed-off waits are not. */
const INSUFFICIENT_PERMISSIONS_RETRY_DELAY = '2 seconds';

export type RunRequirements =
  | LanguageModel.LanguageModel
  | ToolExecutionService
  | ToolResolverService
  | Database.Service
  | Operation.Service
  | Registry.Service
  | Trace.TraceService;

/** What a request needs to keep its messages in a conversation, or neither when it keeps them to itself. */
type OutputOptions =
  | {
      /**
       * Callback for when a message is received from the user, model, or tool.
       * This is useful for streaming the output to a queue.
       */
      onOutput: (message: Message.Message) => Effect.Effect<void, never, never>;
      /**
       * Where the summaries go that keep the conversation inside the model's context window; required, so a producer
       * cannot leave a conversation to be summarized again on every turn.
       */
      compaction: CompactionStore;
    }
  | { onOutput?: undefined; compaction?: undefined };

export type Options = OutputOptions & {
  // TODO(dmaretskyi): Plan to phase out in favor of TracingService and the return type being a stream.
  observer?: GenerationObserver;

  /**
   * When false, turn messages are not appended to the feed or written as persisted trace blocks.
   *
   * @default true
   */
  persist?: boolean;

  /** Refuses a tool call before it runs: the text answered becomes the call's result, and the tool is not called. */
  toolGate?: (name: string) => string | undefined;

  /** Notes placed after a summary, so what the summary dropped is in front of the model again. */
  afterSummary?: Effect.Effect<readonly string[]>;
};

export type RunProps<R = never> = {
  prompt: string | ContentBlock.Any[];
  /** Who the prompt is from, when not the session's reader (e.g. one of several people in a shared agent chat). */
  sender?: Message.Message['sender'];
  /** Id the prompt's message takes: the queued message it stands for, so readers see one message, not two. */
  promptId?: Message.Message['id'];
  // TODO(wittjosiah): Rename to systemPrompt.
  system?: string;
  history?: Message.Message[];
  objects?: Obj.Unknown[];
  skills?: readonly Skill.Skill[];
  /** Rendered inline into the system prompt; passed explicitly rather than inferred from `objects`. */
  instructions?: readonly Instructions.Instructions[];
  toolkit?: OpaqueToolkit.OpaqueToolkit<R>;
};

export type BeginProps = {
  prompt: string | ContentBlock.Any[];
  sender?: Message.Message['sender'];
  promptId?: Message.Message['id'];
  history?: Message.Message[];
};

export type TurnProps<R = never> = {
  system: string;
  toolkit?: OpaqueToolkit.OpaqueToolkit<R>;
};

export type TurnResult = {
  messages: Message.Message[];
  done: boolean;
  /**
   * Provider finish reason for this turn. `pause` means the provider paused a server-tool turn
   * mid-execution (e.g. Anthropic `pause_turn`) and the turn must be resumed by issuing another
   * request without mutating the trailing assistant content.
   */
  finishReason?: ContentBlock.FinishReason;
};

/**
 * Contains message history, tools, current context.
 * Current context means the state of the app, time of day, and other contextual information.
 * It makes requests to the model, its a state machine.
 * It keeps track of the current goal.
 * It manages the context window.
 * Tracks the success criteria of reaching the goal, exposing metrics (stretch).
 * Could be run locally in the app or remotely.
 * Could be personal or shared.
 */
export class Request {
  /** Prevents concurrent execution of session. */
  private readonly _semaphore = Effect.runSync(Semaphore.make(1));

  private readonly _observer: GenerationObserver;
  private readonly _onOutput: (message: Message.Message) => Effect.Effect<void, never, never>;

  /** Message history from queue. */
  // TODO(burdon): Evolve into supporting a git-like graph of messages.
  private _history: Message.Message[] = [];

  /** Pending messages for this session (incl. the current prompt). */
  private _pending: Message.Message[] = [];

  private _started = 0;
  private _ended = 0;
  private _toolCalls = 0;
  /** Turns of this request spent reporting a tool call the toolkit could not resolve. */
  #unresolvedTools = 0;

  /** The turn's prompt, sent on the ephemeral channel once the next model call is under way. */
  #announcement: Message.Message | undefined;

  /** The prompts this request answers, which a summary never covers. */
  readonly #prompts = new Set<string>();

  /** Summaries that stand for messages of this request, with the message each is sent as, by id. */
  readonly #summaries = new Map<string, { compaction: Reducer.Compaction; message: Message.Message }>();

  /** See {@link CompactionStore.load}. */
  readonly #parts = new Map<string, string>();

  /** The provider's report for this request's last model call; none once a summary changed what it counted. */
  #reported: { readonly message: Message.Message['id']; readonly definitions: number } | undefined;

  /** Estimated tokens of the system prompt and tools the next model call sends. */
  #definitions = 0;

  /** Tokens the request must exceed before another compaction, after one that failed or could not free enough. */
  #compactAbove = 0;

  constructor(private readonly _options: Options = {}) {
    this._observer = _options.observer ?? GenerationObserver.noop();
    this._onOutput = _options.onOutput ?? (() => Effect.void);
  }

  get duration(): number {
    return this._ended - this._started;
  }

  get toolCalls(): number {
    return this._toolCalls;
  }

  get pending(): readonly Message.Message[] {
    return this._pending;
  }

  private _submitMessage = (message: Message.Message): Effect.Effect<Message.Message, never, Trace.TraceService> =>
    Effect.gen({ self: this }, function* () {
      this._pending.push(message);
      yield* this._observer.onMessage(message);
      if (this._options.persist === false) {
        return message;
      }
      for (const block of message.blocks) {
        log('write complete block', {
          messageId: message.id,
          role: message.sender.role!,
          block: JSON.stringify(block),
        });
        yield* Trace.write(Trace.CompleteBlock, {
          messageId: message.id,
          role: message.sender.role!,
          block,
        });
      }
      yield* this._onOutput(message);
      return message;
    });

  /**
   * Appends a system-generated note to the turn, addressed to the model: synthetic, so it renders as
   * its own panel rather than as words the reader typed. Used to report a fault the model can act on
   * (an unresolvable tool call) without failing the request.
   */
  submitNotice = (text: string): Effect.Effect<Message.Message, never, Trace.TraceService> =>
    this._submitMessage(
      Obj.make(Message.Message, {
        created: new Date().toISOString(),
        sender: { role: 'user' },
        blocks: [ContentBlock.Text.make({ text, disposition: 'synthetic' })],
      }),
    );

  /**
   * Appends a prompt the reader queued while the turn ran, taken up between model calls: it follows the tool results,
   * so the next call answers it with what the tools returned in view.
   */
  submitPrompt = (message: Message.Message): Effect.Effect<Message.Message, never, Trace.TraceService> =>
    Effect.suspend(() => {
      this.#prompts.add(message.id);
      return this._submitMessage(message);
    });

  getToolCalls = () =>
    pipe(
      [...this._history, ...this._pending],
      Array.reverse,
      Array.takeWhile((_) => _.sender.role === 'assistant'),
      Array.flatMap((_) => _.blocks.filter(ContentBlock.is('toolCall')).map((block) => ({ block, message: _ }))),
      Array.filter((_) => !_.block.providerExecuted),
      Array.reverse,
    );

  /**
   * Initialize a session: set up history and submit the user prompt.
   * Must be called before `runTurn()`.
   */
  begin = ({ prompt, sender, promptId, history = [] }: BeginProps): Effect.Effect<void, RunError, RunRequirements> =>
    Effect.gen({ self: this }, function* () {
      this._started = Date.now();
      this._history = [...history];
      this._pending = [];
      // Per-run allowance: a reused Request must not inherit a spent budget from the previous run.
      this.#unresolvedTools = 0;
      this.#prompts.clear();
      this.#summaries.clear();
      this.#parts.clear();
      this.#reported = undefined;
      this.#compactAbove = 0;

      const userMessage = yield* formatUserPrompt({ prompt, history, sender, promptId });
      // Also sent on the ephemeral channel, as the reply's blocks are: the feed shows the prompt only
      // once its index catches up, which can be after the reply has started streaming in.
      this.#announcement = userMessage;
      this.#prompts.add(userMessage.id);
      yield* this._submitMessage(userMessage);
    }).pipe(Effect.withSpan('AiRequest.begin'));

  /** Shows the turn's prompt to the reader; nothing once it has been shown. */
  #announce = Effect.suspend(() => {
    const announcement = this.#announcement;
    this.#announcement = undefined;
    return announcement === undefined
      ? Effect.void
      : Effect.forEach(
          announcement.blocks,
          (block) => Trace.write(Trace.PartialBlock, { messageId: announcement.id, role: 'user', block }),
          { discard: true },
        );
  });

  /** The conversation as the next model call sends it: summaries in place of the messages they stand for. */
  #view = (): readonly Message.Message[] =>
    Reducer.compacted(
      [...this._history, ...this._pending],
      [...this.#summaries.values()].map(({ compaction }) => compaction),
      {
        idsOf: (message) => [message.id],
        replace: (compaction, [first]) => this.#summaries.get(compaction.id)?.message ?? first,
      },
    );

  #addSummary = (compaction: Reducer.Compaction): void => {
    const message = Message.make({
      id: compaction.id,
      sender: { role: 'user' },
      blocks: Reducer.toPromptBlocks(compaction.summary),
    });
    this.#summaries.set(compaction.id, { compaction, message });
  };

  /**
   * Tokens the next model call will count, as near as can be told before it: what the provider counted for the last one
   * plus an estimate of what came after, or an estimate of it all where no count applies.
   */
  #measure = (
    view: readonly Message.Message[],
    { system, tools }: { system: string; tools?: Readonly<Record<string, Tool.Any>> },
  ): { total: number; definitions: number; messages: readonly number[] } => {
    const messages = AiPreprocessor.estimateMessages(view, { fullTurns: FULL_TURNS }).map(
      (tokens) => tokens * ESTIMATE_MARGIN,
    );
    const sum = (tokens: readonly number[]) => tokens.reduce((total, value) => total + value, 0);
    const last = view.findLastIndex((message) => reportedTokens(message) > 0);
    const reported = last === -1 ? 0 : reportedTokens(view[last]);
    // The reply the report came with is not part of what it counted.
    const counted = view.slice(0, last + 1).findLastIndex((message) => message.sender.role !== 'assistant') + 1;
    const definitions = AiPreprocessor.estimateDefinitions({ system, tools }) * ESTIMATE_MARGIN;
    if (reported > 0 && view[last].id === this.#reported?.message) {
      // The toolkit may have changed since the call the report is for.
      const added = definitions - this.#reported.definitions;
      return { total: reported + added + sum(messages.slice(counted)), definitions, messages };
    }
    const estimated = definitions + sum(messages.slice(0, counted));
    // An earlier turn's report may have counted something else: another thread's view, or the history before a summary.
    const applies = reported > estimated * 0.7 && reported < estimated * 1.5;
    return { total: (applies ? reported : estimated) + sum(messages.slice(counted)), definitions, messages };
  };

  /**
   * Summarizes the start of the conversation when the next model call would fill more than {@link COMPACT_AT} of the
   * model's context window. Checked before every call, and the only place where a request comes to begin with something
   * else than the one before it, which costs the provider's prompt cache: anything else that shortens the history
   * belongs here, to happen along with a summary.
   *
   * A summary that fails leaves the conversation as it was, and the call goes ahead: the window may still hold it.
   */
  #compact = (definitions: {
    system: string;
    tools?: Readonly<Record<string, Tool.Any>>;
  }): Effect.Effect<void, never, LanguageModel.LanguageModel | Trace.TraceService> =>
    Effect.gen({ self: this }, function* () {
      const { contextWindow = Model.DEFAULT_CONTEXT_WINDOW } = yield* Model.CurrentLimits;
      const limit = Math.floor(contextWindow * COMPACT_AT);
      const measure = () => this.#measure(this.#view(), definitions);
      const { total: before, definitions: definitionTokens } = measure();
      this.#definitions = definitionTokens;
      // A reply the provider paused is sent back as it is, for the provider to finish.
      if (before <= Math.max(limit, this.#compactAbove) || this.#view().at(-1)?.sender.role === 'assistant') {
        return;
      }

      // A summary is itself a model round-trip, so it can dominate the wait before the reply the reader asked for.
      yield* this.#announce;
      yield* Trace.emitRequestPhase('summarizing');
      const store = this._options.persist === false ? undefined : this._options.compaction;
      const summaries = this.#summaries.size;
      const summarize = Effect.gen({ self: this }, function* () {
        const loaded = yield* store?.load ?? Effect.succeed(undefined);
        loaded?.parts.forEach((part, id) => this.#parts.set(id, part));
        const known = new Set(this._history.map((message) => message.id));
        const reported = this.#view();
        loaded?.compactions.filter(({ id }) => !known.has(id)).forEach(this.#addSummary);

        const view = this.#view();
        if (view.some(({ id }, index) => id !== reported[index].id)) {
          this.#reported = undefined;
        }
        const { total, messages } = this.#measure(view, definitions);
        if (total <= limit) {
          return;
        }
        const items = view.map((message, index) => this.#planItem(message, messages[index], store !== undefined));
        const ranges = planCompaction(items, {
          excess: total - contextWindow * COMPACT_TO,
          keep: contextWindow * KEEP_NEWEST,
          minimum: contextWindow * MIN_RANGE,
        });
        log('compacting', { tokens: total, limit, ranges });
        for (const { from, to } of ranges) {
          const { blocks } = yield* AiSummarizer.summarize(view.slice(from, to + 1));
          const compaction = { from: view[from].id, to: view[to].id, summary: blocks };
          const id = store ? yield* store.write(compaction) : Obj.ID.random();
          this.#parts.set(id, items[from].part ?? CURRENT_PART);
          this.#addSummary({ ...compaction, id });
          this.#reported = undefined;
        }
      });
      yield* (store ? store.exclusive(summarize) : summarize).pipe(
        Effect.catchCause((cause) =>
          Cause.hasInterrupts(cause)
            ? Effect.interrupt
            : Effect.sync(() => log.warn('conversation not summarized', { error: Cause.squash(cause) })),
        ),
      );

      const after = measure().total;
      this.#compactAbove = after + contextWindow * MIN_RANGE;
      log.info('compacted', { before, after, limit, contextWindow });
      if (this.#summaries.size > summaries) {
        for (const note of this._options.afterSummary ? yield* this._options.afterSummary : []) {
          yield* this.submitNotice(note);
        }
      }
    }).pipe(Effect.withSpan('AiRequest.compact'));

  #planItem = (message: Message.Message, tokens: number, stored: boolean): PlanItem => {
    const current = this._pending.some(({ id }) => id === message.id);
    return {
      message,
      tokens,
      part: this.#prompts.has(message.id)
        ? undefined
        : current
          ? CURRENT_PART
          : (this.#parts.get(message.id) ?? (stored ? undefined : 'history')),
      current,
      summary: message.blocks.some(Reducer.isSummaryText),
    };
  };

  /**
   * Reports a tool call the toolkit could not resolve back to the model, as a turn it can correct.
   *
   * The provider raises this while DECODING its own response — it needs the tool's schema to decode
   * the arguments — so the failure arrives before any tool call reaches the loop, and it kills the
   * whole turn. The usual causes are a skill whose instructions name a tool whose handler this host
   * never contributed, and a model inventing a name; both leave the reader with no reply at all.
   *
   * The tool call itself is lost: the provider discards the event batch it failed in, including the
   * `tool-params-end` the parser needs to complete the block, so nothing dangles in history that
   * would need a matching tool result — a plain note is enough.
   */
  #reportUnresolvedTool = (error: ToolNotFoundError): Effect.Effect<TurnResult, RunError, Trace.TraceService> =>
    Effect.gen({ self: this }, function* () {
      if (++this.#unresolvedTools > MAX_UNRESOLVED_TOOL_TURNS) {
        return yield* Effect.fail(error);
      }

      const { toolName, availableTools } = error.reason;
      log.warn('tool not found; reporting to the model', { tool: toolName, available: availableTools });
      yield* this.submitNotice(
        `The tool '${toolName}' does not exist, so nothing was called. ` +
          `The tools you can call are: ${availableTools.join(', ')}. ` +
          'Continue with those, and say so plainly if the task needs one that is missing.',
      );

      return { messages: [], done: false };
    });

  /**
   * Execute a single turn: one LLM generation followed by tool execution.
   * The toolkit and system prompt can be updated between turns to reflect context changes (e.g. dynamically enabled skills).
   */
  runAgentTurn = <const R = never>({
    system,
    toolkit: opaqueToolkit,
  }: TurnProps<R>): Effect.Effect<TurnResult, RunError, RunRequirements | R> =>
    Effect.gen({ self: this }, function* () {
      log('request', {
        system: { snippet: createSnippet(system), length: system.length },
        pending: this._pending.length,
        history: this._history.length,
      });

      const toolkit = opaqueToolkit ? yield* opaqueToolkit.handlers : undefined;
      yield* this.#compact({ system, tools: toolkit?.tools });
      yield* Trace.emitRequestPhase('encoding-prompt');
      const prompt = yield* AiPreprocessor.preprocessPrompt(this.#view(), {
        system,
        cacheControl: 'ephemeral',
        fullTurns: FULL_TURNS,
        // History can hold calls to tools this turn does not offer (the toolkit changed); kept as
        // calls, they invite the model to call them again.
        tools: toolkit ? Object.keys(toolkit.tools) : undefined,
      });

      markWork('request.prompt-encoded');

      const observer = this._observer;
      const announce = this.#announce;
      let currentMessageId: Obj.ID | null = null;
      let finishReason: ContentBlock.FinishReason | undefined;

      // v4 overloads `streamText` on the presence of `toolkit`, so the two cases branch explicitly
      // rather than passing a possibly-undefined key. Deferred validation lets a call to an unknown tool, or with
      // parameters the tool rejects, through to `callTool`, which answers it; decoded strictly, it fails the whole
      // batch of parts it arrived in and the turn ends without the call.
      const openStream = () =>
        toolkit
          ? LanguageModel.streamText({
              prompt,
              toolkit,
              disableToolCallResolution: true,
              toolCallValidation: 'deferred',
            })
          : LanguageModel.streamText({ prompt, disableToolCallResolution: true });

      // Counts attempts at the provider rather than turns: the retry below re-runs the whole
      // collect, so `Stream.unwrap` re-evaluates this on each attempt and the reader sees the
      // request being re-issued instead of an unexplained stall.
      let attempt = 0;
      const stream = Stream.unwrap(
        Effect.gen(function* () {
          yield* Trace.emitRequestPhase('contacting-provider', { attempt: ++attempt });
          // Forked to run once the call has gone out rather than written before it: rendering the prompt
          // is the reader's page work, so it runs while the provider answers instead of delaying the request.
          // Detached, since the effect that opens the stream returns at once and would take a child with it.
          yield* Effect.yieldNow.pipe(Effect.andThen(announce), Effect.forkDetach);
          return openStream();
        }),
      );

      // Set once any block of this attempt has been submitted, after which the request cannot be
      // re-issued: the messages are already in `_pending` and a second attempt would duplicate them.
      let emitted = false;

      const messages = yield* stream.pipe(
        withoutToolCallParsing,
        AiParser.parseResponse({
          emitPartial: true,
          // Tagged chain-of-thought (<cot>/<think>/<reasoning>) becomes reasoning blocks, which the
          // UI renders per view type; flattened to prose it can neither be shown nor hidden.
          parseReasoningTags: true,
          onBegin: () => observer.onBegin(),
          onBlock: (block) => observer.onBlock(block),
          onPart: (part) => observer.onPart(part as any),
          onEnd: (summary) => observer.onEnd(summary),
        }),
        Stream.map((block) => enrichToolCallBlock(block, toolkit)),
        Stream.mapEffect(
          (block) =>
            Effect.gen({ self: this }, function* () {
              // A model that answers before the forked announcement runs must not show its reply
              // ahead of the prompt; a no-op once the prompt has gone out.
              yield* announce;
              if (block._tag === 'stats' && block.finishReason !== undefined) {
                finishReason = block.finishReason;
              }
              if (block.pending) {
                currentMessageId ??= Obj.ID.random();
                log('emit ephemeral message', { id: currentMessageId, type: block._tag });
                yield* Trace.write(Trace.PartialBlock, {
                  messageId: currentMessageId,
                  role: 'assistant',
                  block,
                });
                return Option.none();
              } else {
                currentMessageId ??= Obj.ID.random();
                const id = currentMessageId;
                currentMessageId = null;
                log('emit complete message', { id, type: block._tag });
                emitted = true;
                if (block._tag === 'stats') {
                  this.#reported = { message: id, definitions: this.#definitions };
                }
                const message = Obj.make(Message.Message, {
                  id,
                  created: new Date().toISOString(),
                  sender: { role: 'assistant' },
                  blocks: [block],
                });
                return Option.some(yield* this._submitMessage(message));
              }
            }),
          { concurrency: 1, unordered: false },
        ),
        Stream.filterMap((value) => (Option.isSome(value) ? Result.succeed(value.value) : Result.failVoid)),
        Stream.runCollect,
        Effect.retry({
          schedule: Schedule.spaced(INSUFFICIENT_PERMISSIONS_RETRY_DELAY).pipe(
            Schedule.jittered,
            Schedule.upTo({ times: INSUFFICIENT_PERMISSIONS_RETRIES }),
          ),
          while: (error) => {
            if (emitted || !isInsufficientPermissions(error)) {
              return false;
            }
            log.warn('insufficient permissions; retrying request', { error });
            return true;
          },
        }),
      );
      log('messages', { messages });

      // A paused server-tool turn (e.g. Anthropic `pause_turn`) is not complete: the provider
      // expects the assistant content to be resent so it can finish executing the server tool.
      // No local tool execution is needed — just another request.
      if (finishReason === 'pause') {
        return { messages, done: false, finishReason };
      }

      const toolCalls = this.getToolCalls();

      if (toolCalls.length === 0) {
        this._ended = Date.now();
        return { messages, done: true, finishReason };
      } else if (!toolkit) {
        throw new Error('No toolkit provided');
      }

      return { messages, done: false, finishReason };
    }).pipe(
      Effect.catchIf(isToolNotFound, (error) => this.#reportUnresolvedTool(error)),
      Effect.withSpan('AiRequest.runAgentTurn'),
    );

  runTools = <const R = never>({
    toolkit: opaqueToolkit,
  }: {
    toolkit?: OpaqueToolkit.OpaqueToolkit<R>;
  }): Effect.Effect<void, RunError, RunRequirements | R> =>
    Effect.gen({ self: this }, function* () {
      const toolkit = opaqueToolkit ? yield* opaqueToolkit.handlers : undefined;
      markWork('request.tools-begin');
      const toolCalls = this.getToolCalls();
      // A turn can end with no calls to run — a turn recovered from an unresolvable tool call leaves
      // none. Submitting anyway would append a tool message with no blocks, which the provider
      // rejects as empty content.
      if (toolCalls.length === 0) {
        return;
      }
      const toolGate = this._options.toolGate;
      const toolResults = yield* Effect.forEach(toolCalls, ({ block, message }) =>
        Effect.gen(function* () {
          if (!toolkit) {
            throw new Error('No toolkit provided');
          }
          const refusal = toolGate?.(block.name);
          if (refusal !== undefined) {
            return {
              _tag: 'toolResult',
              toolCallId: block.toolCallId,
              name: block.name,
              error: refusal,
              providerExecuted: false,
            } satisfies ContentBlock.ToolResult;
          }
          // Tool execution is where an agentic turn spends most of its time, and it produces no
          // streamed content, so the tool's name is the only progress the reader has.
          yield* Trace.emitRequestPhase('calling-tool', { detail: block.name });
          return yield* callTool(toolkit, block);
        }),
      );
      markWork('request.tools-called');

      yield* this._submitMessage(
        Obj.make(Message.Message, {
          created: new Date().toISOString(),
          sender: { role: 'tool' },
          blocks: toolResults,
        }),
      );

      this._toolCalls += toolResults.length;
    }).pipe(Effect.withSpan('AiRequest.runTools'));

  /**
   * Run a full conversation turn loop. Equivalent to calling `begin()` then `runTurn()` in a loop.
   */
  run = <const R = never>({
    prompt,
    sender,
    system: systemTemplate,
    history = [],
    objects = [],
    skills = [],
    instructions = [],
    toolkit,
  }: RunProps<R>): Effect.Effect<Message.Message[], RunError, RunRequirements | R> =>
    Effect.gen({ self: this }, function* () {
      const system = yield* formatSystemPrompt({ system: systemTemplate, skills, objects, instructions }).pipe(
        Effect.orDie,
      );
      yield* this.begin({ prompt, sender, history });

      do {
        const { done, finishReason } = yield* this.runAgentTurn({ system, toolkit });
        if (done) {
          break;
        }
        // A paused server-tool turn resumes with another request and no local tool execution.
        if (finishReason === 'pause') {
          continue;
        }
        yield* this.runTools({ toolkit });
      } while (true);

      log('done', { pending: this._pending.length, duration: this.duration, tools: this._toolCalls });
      return this._pending;
    }).pipe(this._semaphore.withPermits(1), Effect.withSpan('AiRequest.run'));
}

/** The part of the conversation the turn in progress writes (see {@link CompactionStore.load}). */
const CURRENT_PART = 'turn';

/** The estimate runs about a tenth below what providers count. */
const ESTIMATE_MARGIN = 1.1;

/** Prompt tokens the provider reported for the model call that ended with `message`; zero when it holds no report. */
const reportedTokens = (message: Message.Message): number =>
  message.blocks.reduce((tokens, block) => (block._tag === 'stats' ? (block.usage?.inputTokens ?? 0) : tokens), 0);

/**
 * Annotates `toolCall` blocks with metadata about the backing Operation, when one exists.
 * Tool calls that resolve to a toolkit handler (no Operation) are left unchanged so callers can
 * distinguish operation invocations from inline tool calls.
 */
const enrichToolCallBlock = (
  block: ContentBlock.Any,
  toolkit: Toolkit.WithHandler<any> | undefined,
): ContentBlock.Any => {
  if (block._tag !== 'toolCall' || !toolkit) {
    return block;
  }
  const tool = toolkit.tools[block.name];
  if (!tool) {
    return block;
  }
  // Some tools (provider-defined, raw MCP) don't carry an Effect `Context` for annotations and
  // `getOperationFromTool` throws. Be defensive: treat any failure as "no operation".
  let operationOpt: Option.Option<Operation.Definition.Any>;
  try {
    operationOpt = getOperationFromTool(tool);
  } catch {
    return block;
  }
  if (Option.isNone(operationOpt)) {
    return block;
  }
  const { meta } = operationOpt.value;
  return {
    ...block,
    operationKey: meta.key,
    operationName: meta.name,
    operationIcon: meta.icon,
  } satisfies ContentBlock.ToolCall;
};

const createSnippet = (text: string, len = 32) =>
  text.length <= len * 2 ? text : [text.slice(0, len), '...', text.slice(-len)].join('');

// TODO(dmaretskyi): Extract as a general util.
const logDump = (message: string, data: unknown) => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { writeFileSync } = require('node:fs');
  const path = `/tmp/log-data-${Date.now()}.json`;
  writeFileSync(path, JSON.stringify(data, null, 2));
  log.info(message, { path });
};
