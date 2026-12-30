//
// Copyright 2025 DXOS.org
//

import * as AiError from 'effect/ai/AiError';
import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import * as Stream from 'effect/Stream';

import { AiModelNotAvailableError, type AiService, Model, type OpaqueToolkit } from '@dxos/ai';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import {
  AiContext,
  AiSession,
  ToolExecutionServices,
  TrajectoryStore,
  createSystemPrompt,
  formatSystemPrompt,
} from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import type * as Credential from '@dxos/compute/Credential';
import type * as Instructions from '@dxos/compute/Instructions';
import * as Operation from '@dxos/compute/Operation';
import type * as Process from '@dxos/compute/Process';
import type * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Skill from '@dxos/compute/Skill';
import * as Trace from '@dxos/compute/Trace';
import type * as Trajectory from '@dxos/compute/Trajectory';
import { Database, Feed, Obj, Ref, type Registry } from '@dxos/echo';
import { UsageQuotaExceededError } from '@dxos/edge-client';
import * as EffectEx from '@dxos/effect/EffectEx';
import { BaseError } from '@dxos/errors';
import { DXN } from '@dxos/keys';
import { log } from '@dxos/log';
import { ContentBlock, Message } from '@dxos/types';
import { markWork } from '@dxos/util';

import { TurnReviewSkill } from '#skills';
import { AssistantOperation } from '#types';

import { findInCause } from '../util/error-cause.ts';
import { makeFeedTrajectory } from './feed-trajectory.ts';
import { arrangeLanes, makeLaneRowCache } from './lanes.ts';
import { Outbox, type OutboxEntry, PromptCancelledError } from './outbox.ts';
import { providerForModel } from './presets.ts';
import { type ChatRequestContext, createPromptContent } from './prompt.ts';
import { EMPTY_THREAD, type ThreadProjection, projectThread, streamedLanes } from './thread.ts';
import { EMPTY_VIEW, type TrajectoryView, selectThread } from './trajectory-view.ts';

/**
 * Space-scoped services materialised by the layer passed into
 * {@link ChatModel}. Mirrors the tag list that
 * {@link useChatModel} passes to {@link ServiceBroker.provide}.
 */
export type SpaceServices =
  | Database.Service
  | Credential.CredentialsService
  | AiService.AiService
  | Agent.Service
  | Registry.Service
  | OpaqueToolkit.OpaqueToolkitProvider;

export type ChatModelOptions = {
  /**
   * The model the chat's picker shows selected. The agent process reads the model off the chat, so
   * this is stamped onto a chat that has not selected one before its first request — otherwise the
   * picker and the process would disagree about what the conversation runs on.
   */
  model?: DXN.DXN;
  // The provider is a global setting rather than the chat's, carried so the agent process resolves
  // the (provider, id) pair — the catalog's shared model ids are ambiguous without it.
  provider?: DXN.DXN;
  modelRegistry?: Model.Registry;
  registry?: Registry.Registry;
  observableRegistry?: AtomRegistry.AtomRegistry;
  /**
   * For tracing.
   */
  chat?: Ref.Ref<Agent.Session>;
  system?: string;
  /** Who this chat model's prompts come from, when the chat is one of several people's with one agent. */
  sender?: Agent.PromptSender;
  /** Binds {@link TurnReviewSkill} so each turn is reviewed for struggles (opt-in setting). */
  reportStruggles?: boolean;
  /** The chat's folded feed (see `feedTrajectory`); without it the model folds its own, with no stored checkpoints. */
  trajectory?: Atom.Atom<TrajectoryView>;
  /** The fork this model shows and sends into: main up to the fork point, then the fork. Main when absent. */
  thread?: Trajectory.ThreadId;
};

/** How long a prompt sent now may take to show in the agent's queue before the press on it fails. */
const DELIVERY_TIMEOUT_MS = 10_000;

/** A press on "send now" that did nothing, since the agent does not have the prompt yet. */
export class PromptNotDeliveredError extends BaseError.extend(
  'PromptNotDeliveredError',
  'The agent has not received every waiting prompt yet, so this one could not be sent now. Try again in a moment.',
) {}

/** A prompt held back because a change to the chat's skills, objects or connectors, made before it, was not saved. */
export class PromptNotSentError extends BaseError.extend(
  'PromptNotSentError',
  'A change to what this chat can use was not saved, so the message was not sent. Check the change, then send the message again.',
) {}

const defaultOptions: Partial<ChatModelOptions> = {
  model: Model.DEFAULT_EDGE,
};

export type ChatRequestOptions = {};

export type ChatRequest = {
  message: string;
  /** `synthetic` marks system-generated turn content (e.g. a completed inline flow reporting itself). */
  disposition?: ContentBlock.Text['disposition'];
  /** Ephemeral context (e.g. companion-document selection) captured at submit time. */
  context?: ChatRequestContext;
  /** The prompt's content as it was first submitted, for a queued prompt sent again unchanged. */
  blocks?: readonly ContentBlock.Any[];
  options?: ChatRequestOptions;
};

export type ChatSendOptions = {
  /**
   * Runs before the prompt is dispatched — after it is already showing — and a rejection fails the
   * prompt. Lets a transient chat persist and flush its conversation feed so the agent can resolve it.
   */
  prepare?: () => Promise<void> | void;
};

/** What a cancel stopped. */
export type ChatCancelResult = {
  /** The request that was stopped before the agent took its prompt, so the prompt is in no conversation. */
  withdrawn?: ChatRequest;
};

/** Settles the dispatch of one prompt: resolved once the agent holds it, rejected if it never will. */
export type PromptSubmission = {
  resolve: () => void;
  reject: (error: unknown) => void;
  /** Settles with why the prompt must not be sent, if a context change under way when it was submitted is not saved. */
  unsaved?: Promise<PromptNotSentError | undefined>;
};

type OutboxPayload = { request: ChatRequest; prepare?: () => Promise<void> | void } & Pick<PromptSubmission, 'unsaved'>;

/** One call of `request`, from its start until the agent holds the prompt or the call ends. */
type RequestAttempt = { readonly request: ChatRequest; submitted: boolean; cancelled: boolean };

/** The words of a prompt, without the system-generated context riding on it. */
const promptText = (blocks: readonly ContentBlock.Any[]): string =>
  blocks
    .flatMap((block) => (block._tag === 'text' && block.disposition !== 'synthetic' ? [block.text] : []))
    .join('\n');

/** Wakes the agent to answer a turn that failed after its prompt was already delivered. */
const RETRY_PROMPT = 'The previous request failed before you finished answering. Continue from where you left off.';

/** User-facing message shown when an AI request is rejected for exceeding the account usage quota (HTTP 429). */
const QUOTA_EXCEEDED_MESSAGE = 'You have reached your AI usage limit for this period.';

/** An actionable next-step a chat error surfaces in its toast; the label key is resolved by the chat UI. */
export type ChatErrorAction = { readonly labelKey: string };

/**
 * Display error for an over-quota (HTTP 429) rejection. Declares an {@link action} so the chat toast can
 * offer a usage-dashboard link declaratively — the UI renders whatever action an error declares rather
 * than branching on the error type.
 */
export class AiUsageQuotaError extends Error {
  readonly action: ChatErrorAction = { labelKey: 'view-usage.label' };
}

/**
 * Matches an over-quota rejection (EDGE responds 429) in error text. The typed
 * {@link UsageQuotaExceededError} is wrapped deep in the cause chain and does not survive the
 * agent-process boundary — the failure is rendered to a string via `Cause.pretty`, which drops
 * nested causes — so detection also relies on the HTTP 429 that `@effect/ai`'s
 * {@link AiError.HttpResponseError} embeds in its message (e.g. "... (429 POST ..."), and on the AI
 * protocol route on the text of a `QuotaExhaustedError` ("Quota exhausted ..."), which carries no status.
 */
const QUOTA_PATTERN = /\b429\b|rate.?limit|too many requests|usage quota|quota exceeded|quota exhausted/i;

/** Whether an error denotes an over-quota (HTTP 429) rejection, detected by typed status or message text. */
const isQuotaError = (err: unknown): boolean => {
  if (AiError.isAiError(err)) {
    // v4 classifies the failure semantically on `reason` rather than by status; these are the two
    // shapes a 429 arrives as.
    if (err.reason._tag === 'RateLimitError' || err.reason._tag === 'QuotaExhaustedError') {
      return true;
    }
    return QUOTA_PATTERN.test(describeAiError(err));
  }
  return typeof err === 'string' && QUOTA_PATTERN.test(err);
};

/** `description` is declared on only some reason variants; the wrapper's `message` is the fallback. */
const describeAiError = (err: AiError.AiError): string =>
  ('description' in err.reason ? err.reason.description : undefined) ?? err.message;

/**
 * Matches an {@link AiModelNotAvailableError} in error text. Like the quota case, the typed error
 * does not always survive the agent-process boundary — the failure is rendered with `Cause.pretty`,
 * which drops nested causes — so detection also reads the message it stringifies to.
 */
const MODEL_UNAVAILABLE_PATTERN = /AI Model not available:\s*(\S+?):?(?=\s|$)/i;

/**
 * Matches the first line of a stringified {@link AiError.AiError} ("…AiError: Module.method: detail"), the
 * form a provider failure takes once it has crossed the agent-process boundary.
 */
const AI_ERROR_PATTERN = /AiError: [\w$.]+: ([^\n]+)/;

/** The provider's own description of a failure that arrived stringified, anywhere in the cause chain. */
const stringifiedAiErrorText = (err: unknown): string | undefined => {
  const visited = new Set<unknown>();
  for (
    let current = err;
    current && !visited.has(current);
    current = current instanceof Error ? current.cause : undefined
  ) {
    visited.add(current);
    const text = typeof current === 'string' ? current : current instanceof Error ? current.message : '';
    const detail = text.match(AI_ERROR_PATTERN)?.[1]?.trim();
    if (detail) {
      return detail;
    }
  }
  return undefined;
};

/** The displayable text of a failure, which reaches the chat either typed or already stringified. */
const errorText = (err: unknown): string => (typeof err === 'string' ? err : err instanceof Error ? err.message : '');

/** The model of a model-unavailable rejection, by typed context or message text. */
const unavailableModel = (err: unknown): string | undefined => {
  const typed = findInCause(err, AiModelNotAvailableError.is);
  if (typed) {
    return String(typed.context.model);
  }
  return errorText(err).match(MODEL_UNAVAILABLE_PATTERN)?.[1];
};

/**
 * Maps a failure from the agent fiber to an error suitable for display.
 * An over-quota (HTTP 429) rejection is surfaced as an actionable usage-limit message; the typed
 * {@link UsageQuotaExceededError} only survives on the direct path, so {@link isQuotaError} also
 * recognizes the stringified 429 the chat receives across the agent-process boundary.
 * A model the configured provider does not serve names that model, since the fix is to pick another
 * one in settings.
 * Other {@link AiError}s originate from the AI service and are actionable by the user
 * (e.g., "model 'x' not found", "Connection refused"), so their detail is propagated.
 * Any other failure is treated as an internal/unexpected error and reported generically
 * to avoid leaking implementation detail.
 */
export const parseError = (err: unknown): Error => {
  if (PromptNotSentError.is(err)) {
    return err;
  }

  const quotaError = findInCause(err, UsageQuotaExceededError.is);
  if (quotaError || isQuotaError(err)) {
    return new AiUsageQuotaError(quotaError?.message?.trim() || QUOTA_EXCEEDED_MESSAGE, { cause: err });
  }

  const model = unavailableModel(err);
  if (model) {
    return new Error(`The model is not available: ${model}`, { cause: err });
  }

  let message: string | undefined;
  if (AiError.isAiError(err)) {
    message = describeAiError(err).trim();
  } else if (typeof err === 'string') {
    // TODO(burdon): This is brittle.
    // UnknownError: ChatCompletionsClient.streamText: model 'gemma3:27b' not found
    const [, model] = err.match(/model\s+'([^']+)'\s+not\s+found/i) || [];
    if (model) {
      message = `The model is not available: ${model}`;
    }
  }

  if (!message) {
    message = stringifiedAiErrorText(err);
  }

  if (!message) {
    message = 'An unexpected error occurred.';
  }

  return new Error(message, { cause: err });
};

/**
 * What the chat UI reads and acts through: the live model over an agent ({@link LiveChatModel}), or a fixed run
 * replayed with no agent behind it (`ReplayChatModel`).
 */
export interface ChatModel {
  /** Whether a reply is streaming. */
  readonly streaming: Atom.Atom<boolean>;
  /** Whether a request is in flight. */
  readonly active: Atom.Atom<boolean>;
  /** Messages of the current turn not yet in the feed. */
  readonly messages: Atom.Atom<Message.Message[]>;
  readonly error: Atom.Atom<Option.Option<Error>>;
  /** Whether the last request failed in a way {@link retry} can recover from. */
  readonly retryable: Atom.Atom<boolean>;
  /** Prompts sent from this chat that the agent has not taken up yet, in submit order. */
  readonly outbox: Atom.Atom<readonly OutboxEntry[]>;
  /** The feed folded into what the chat renders. */
  readonly trajectory: Atom.Atom<TrajectoryView>;
  /** The thread the model is opened on; main when absent. */
  readonly threadId?: Trajectory.ThreadId;
  /** The rows the thread renders. */
  readonly thread: Atom.Atom<ThreadProjection>;
  readonly mcpErrors: Atom.Atom<readonly Trace.PayloadType<typeof Trace.McpServerError>[]>;
  /** What the running request is doing, for the activity line. */
  readonly activity: Atom.Atom<Trace.PayloadType<typeof Trace.RequestPhase> | undefined>;
  /** The skills and objects bound to the conversation; none for a model with no conversation behind it. */
  readonly context: AiContext.Binder | undefined;
  readonly registry: Registry.Registry | undefined;
  getTools(): Promise<Record<string, any>>;
  getSystemPrompt(): Promise<string>;
  /** Shows a prompt at once and dispatches it; returns the outbox id, its thread row. */
  send(request: ChatRequest, options?: ChatSendOptions): string;
  removePrompt(id: string): void;
  /** Stops the running turn and sends a queued prompt next, ahead of the others still waiting. */
  sendNow(id: string): Promise<void>;
  request(request: ChatRequest, submission?: PromptSubmission): Promise<void>;
  enqueue(request: ChatRequest): Promise<void>;
  /** Follows the agent's work while mounted; returns the unsubscribe. */
  adopt(): () => void;
  cancel(): Promise<ChatCancelResult>;
  /** Runs the failed request again; one the agent already holds is resumed rather than sent twice. */
  retry(): Promise<void>;
  dismissMcpErrors(): void;
  updateName(session: Agent.Session): Promise<void>;
}

/**
 * Handles interactions with the AI service.
 * Uses AgentService to spawn a process-backed agent and subscribes to ephemeral trace events for streaming.
 */
export class LiveChatModel implements ChatModel {
  readonly #registry: AtomRegistry.AtomRegistry;

  /** Pending messages (finalized, non-streaming). */
  readonly #pending = Atom.make<Message.Message[]>([]);

  /** Currently streaming messages (from ephemeral trace events). */
  readonly #streaming = Atom.make<Message.Message[]>([]);

  /** Set of message IDs that have been finalized (non-pending delivered via ephemeral). */
  readonly #finalizedIds = new Set<string>();

  /** Lane rows kept between arrangements, so a lane's card keeps its identity while the chat is open. */
  readonly #laneRows = makeLaneRowCache();

  /** Timestamp of the newest trace event applied this turn, overall and per streamed message. */
  #appliedAt = 0;
  readonly #appliedAtByMessage = new Map<string, number>();

  /** Currently active request fiber. */
  #requestFiber: Fiber.Fiber<void, unknown> | undefined;

  /** Fiber following a turn this chat model did not issue ({@link adopt}). */
  #observeFiber: Fiber.Fiber<void, unknown> | undefined;

  /** Last request (for retries). */
  #lastRequest: ChatRequest | undefined;

  /** What {@link retryable} shows, held here since an atom nobody reads is reset. */
  #canRetry = false;

  /** Whether {@link #lastRequest} reached the agent, which then already holds it in its trajectory. */
  #lastRequestSubmitted = false;

  /** Set once a rename is scheduled, so a prompt sent before the name lands does not schedule another. */
  #nameScheduled = false;

  /** Streaming state. */
  public readonly streaming = Atom.make<boolean>((get) => get(this.#streaming).length > 0);

  /** Active state. */
  public readonly active = Atom.make(false);

  /** Array of Messages (incl. the current message being streamed). */
  public readonly messages = Atom.make<Message.Message[]>((get) => [...get(this.#pending), ...get(this.#streaming)]);

  /** Last error. */
  public readonly error = Atom.make<Option.Option<Error>>(Option.none());

  public readonly retryable = Atom.make<boolean>(false);

  readonly #outbox: Outbox<OutboxPayload>;

  /** The request being started, so a cancel can tell a prompt the agent took from one it never got. */
  #attempt: RequestAttempt | undefined;

  /** Queue entries this client cancelled, hidden at once: the feed's own view drops them a query later. */
  readonly #withdrawn = Atom.make<ReadonlySet<string>>(new Set<string>()).pipe(Atom.keepAlive);

  /** Settles once the last {@link sendNow} has. */
  #sendingNow: Promise<void> = Promise.resolve();

  /** The row each waiting prompt moved to when {@link sendNow} sent it again, by its old row. */
  readonly #resent = new Map<string, string>();

  /** The row of the prompt {@link sendNow} last put first. */
  #sentFirst: string | undefined;

  /** The thread each streamed message was written in, or the prompt it answers when that ran on main. */
  readonly #streamedThreads = Atom.make<ReadonlyMap<string, string>>(new Map<string, string>());

  /** Prompts sent from this chat, from submit onwards, in submit order (see {@link send}). */
  public readonly outbox: Atom.Atom<readonly OutboxEntry[]>;

  /** The feed's messages, live: what the outbox and the streamed turn are reconciled against. */
  readonly #feedMessages: Atom.Atom<readonly Message.Message[]>;
  /** The trajectory as this model shows it: main, or one fork. */
  readonly #selected: Atom.Atom<TrajectoryView>;

  /** The feed folded into what the chat renders besides the thread: pending alarms and self-wakes. */
  public readonly trajectory: Atom.Atom<TrajectoryView>;

  /**
   * What the chat renders: the feed's turns, the turn streaming now, and the prompts on their way to
   * the agent, reconciled into one list (see `projectThread`). The UI reads this and nothing else.
   */
  public readonly thread: Atom.Atom<ThreadProjection>;

  /**
   * MCP server connection errors observed during the most recent request.
   * Misconfigured/unreachable servers are dropped from the toolkit so the chat
   * keeps working; the entries here let the UI display which servers failed.
   */
  public readonly mcpErrors = Atom.make<readonly Trace.PayloadType<typeof Trace.McpServerError>[]>([]);

  /**
   * Stage the in-flight request has reached, or `undefined` when there is nothing to report.
   *
   * Tracks the whole turn rather than only the wait before the first token: an agentic turn streams
   * a little, then calls tools for a long time, so a line cleared at the first block reads as a
   * request that has finished. Cleared when the turn settles or is cancelled.
   */
  public readonly activity = Atom.make<Trace.PayloadType<typeof Trace.RequestPhase> | undefined>(undefined);

  constructor(
    private readonly _conversation: AiSession.Session,
    private readonly _runtime: Capabilities.ProcessManagerRuntime,
    private readonly _feed: Feed.Feed,
    /**
     * Pre-built layer that materialises {@link SpaceServices}. Built via
     * {@link ServiceBroker.provide} with the {@link ServiceBroker} already
     * supplied (hence `RIn = never`); the {@link ServiceNotAvailableError}
     * error channel surfaces when a tag is not available for the space.
     * Provided to every effect run by the chat model so the underlying
     * {@link ProcessManagerRuntime} has access to space-affinity services.
     */
    private readonly _spaceLayer: Layer.Layer<SpaceServices, ServiceBroker.ServiceNotAvailableError, never>,
    private readonly _options: ChatModelOptions = defaultOptions,
  ) {
    this.#registry = this._options.observableRegistry ?? AtomRegistry.make();
    this.#outbox = new Outbox(this.#registry, (payload) => this.#dispatch(payload));
    this.outbox = this.#outbox.entries;
    this.trajectory = this._options.trajectory ?? makeFeedTrajectory(this._feed);
    this.#selected = Atom.make((get) => selectThread(get(this.trajectory), this._options.thread));
    this.#feedMessages = Atom.make((get) => {
      const withdrawn = get(this.#withdrawn);
      const messages = get(this.#selected).messages;
      return withdrawn.size > 0 ? messages.filter((message) => !withdrawn.has(message.id)) : messages;
    });
    this.thread = Atom.make((get) => {
      const view = get(this.#selected);
      const thread = this._options.thread;
      const pending = get(this.messages);
      // A subagent's model adopts the whole process's stream, which carries main and every other lane as well.
      const subagent = thread !== undefined && view.lanes.some((lane) => lane.id === thread && lane.kind === 'fresh');
      const projection = projectThread({
        feedMessages: get(this.#feedMessages),
        pendingMessages: subagent
          ? pending.filter((message) => get(this.trajectory).laneOf.get(message.id) === thread)
          : pending,
        discarded: view.discarded,
        rewindFrom: get(Obj.atom(this._feed)).rewindFrom,
        outbox: get(this.outbox),
        sender: this._options.sender,
        laneOf: view.laneOf,
        streamedLanes: streamedLanes(get(this.#streamedThreads), view),
      });
      const arranged = arrangeLanes({
        messages: projection.messages,
        tail: projection.tail,
        lanes: view.lanes,
        laneOf: projection.laneOf,
        delivery: projection.delivery,
        cache: this.#laneRows,
      });
      return { ...projection, ...arranged };
    });
    if (this._options.model && !this._options.system) {
      const capabilities = this._options.modelRegistry?.getCapabilities(this._options.model) ?? {};
      this._options.system = createSystemPrompt(capabilities);
    }
  }

  get context(): AiContext.Binder {
    return this._conversation.context;
  }

  get conversation() {
    return this._conversation;
  }

  /** The fork or subagent thread this model shows; main when absent. */
  get threadId(): Trajectory.ThreadId | undefined {
    return this._options.thread;
  }

  get registry() {
    return this._options.registry;
  }

  get system(): string {
    return this._options.system ?? '';
  }

  async getTools(): Promise<Record<string, any>> {
    await this.context.whenRead();
    return this._runtime.runPromise(
      Effect.provide(this._conversation.getTools(), ToolExecutionServices.pipe(Layer.provideMerge(this._spaceLayer))),
    );
  }

  async getSystemPrompt(): Promise<string> {
    await this.context.whenRead();
    return this._runtime.runPromise(
      Effect.gen({ self: this }, function* () {
        const skills = this.context.getSkills();
        const objects = this.context.getObjects();
        const instructions = yield* this.#getInstructions();
        return yield* formatSystemPrompt({ system: this._options.system, skills, objects, instructions });
      }).pipe(Effect.provide(this._spaceLayer), Effect.orDie),
    );
  }

  /**
   * Resolves the chat's steering instructions, if any — the local `AiSession` used for system-prompt
   * formatting is feed-centric, so the ref is resolved here and handed down.
   */
  #getInstructions(): Effect.Effect<Instructions.Instructions[], never, Database.Service> {
    return Effect.gen({ self: this }, function* () {
      const instructionsRef = this._options.chat?.target?.instructions;
      if (!instructionsRef) {
        return [];
      }

      const instructions = yield* Database.load(instructionsRef).pipe(Effect.orElseSucceed(() => undefined));
      return instructions ? [instructions] : [];
    });
  }

  /**
   * Sends a prompt the reader typed: it joins {@link outbox} at once — the thread shows it in the
   * same frame, before anything is persisted — and is then dispatched in submit order, as a request
   * when the agent is idle and queued behind the running turn otherwise.
   *
   * Returns the outbox id, which is the prompt's thread row for its whole life.
   */
  send(request: ChatRequest, { prepare }: ChatSendOptions = {}): string {
    const content = createPromptContent(request);
    const blocks = typeof content === 'string' ? [ContentBlock.Text.make({ text: content })] : content;
    // What the feed holds now cannot be this prompt's echo, however alike it reads.
    const known = new Set(this.#registry.get(this.#feedMessages).map(({ id }) => id));
    return this.#outbox.add({ request, prepare, unsaved: this.#unsavedChange() }, { blocks, known }).id;
  }

  /** Forgets a prompt this client sent; withdrawing one the agent's queue holds is the feed's business. */
  removePrompt(id: string): void {
    this.#outbox.remove(id);
  }

  /**
   * Stops the running turn and sends the queued prompt `id` (its thread row) next, with the other
   * waiting prompts behind it in the order they had.
   *
   * The whole queue is withdrawn and sent again: a stopped process's queue is discarded by the one
   * that replaces it, so a prompt left in it would be lost rather than follow.
   */
  sendNow(id: string): Promise<void> {
    // One at a time: two that overlap would each read the same waiting prompts and send them all again.
    const sending = this.#sendingNow.then(async () => {
      const row = this.#currentRow(id);
      // A repeated press on the row the prompt had before: it is going next already.
      if (row === id || row !== this.#sentFirst) {
        await this.#sendNow(row);
      }
    });
    this.#sendingNow = sending.catch(() => {});
    return sending;
  }

  /** The row a waiting prompt has now, however often it was sent again since it had `id`. */
  #currentRow(id: string): string {
    const resent = this.#resent.get(id);
    return resent === undefined ? id : this.#currentRow(resent);
  }

  /**
   * Waits until the agent has every prompt sent so far, those sent meanwhile included: one sent again while its first
   * dispatch still runs would reach the agent twice. Dispatching settles before a remote queue shows the prompt; fails
   * when that takes too long.
   */
  async #allDelivered(): Promise<void> {
    const hasSent = () =>
      [...this.#registry.get(this.thread).delivery.values()].some(({ status }) => status === 'sent');
    const { idle } = this.#outbox;
    await idle;
    if (hasSent()) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          unsubscribe();
          reject(new PromptNotDeliveredError());
        }, DELIVERY_TIMEOUT_MS);
        const unsubscribe = this.#registry.subscribe(this.thread, () => {
          if (!hasSent()) {
            clearTimeout(timer);
            unsubscribe();
            resolve();
          }
        });
      });
    }
    if (idle !== this.#outbox.idle || hasSent()) {
      await this.#allDelivered();
    }
  }

  async #sendNow(id: string): Promise<void> {
    await this.#allDelivered();
    const { messages, delivery } = this.#registry.get(this.thread);
    const waiting = messages.flatMap((row) => {
      const state = delivery.get(row.id);
      return state?.status === 'delivered' ? [{ row, state }] : [];
    });
    const target = waiting.find(({ row }) => row.id === id);
    if (!target) {
      return;
    }

    if (this.#registry.get(this.active)) {
      await this.cancel();
    }

    const entryIds = waiting.flatMap(({ state }) => (state.entryId ? [state.entryId] : []));
    await this._runtime.runPromise(
      Effect.forEach(entryIds, (entryId) => TrajectoryStore.cancelPrompt(this._feed, entryId), { discard: true }).pipe(
        Effect.provide(this._spaceLayer),
      ),
    );

    this.#registry.update(this.#withdrawn, (withdrawn) => new Set([...withdrawn, ...entryIds]));
    for (const { state } of waiting) {
      if (state.outboxId) {
        this.#outbox.remove(state.outboxId);
      }
    }
    const known = new Set([...this.#registry.get(this.#feedMessages).map(({ id }) => id), ...entryIds]);
    for (const { row } of [target, ...waiting.filter((item) => item !== target)]) {
      const blocks = [...row.blocks];
      const { id: resent } = this.#outbox.add({ request: { message: promptText(blocks), blocks } }, { blocks, known });
      this.#resent.set(row.id, resent);
      if (row === target.row) {
        this.#sentFirst = resent;
      }
    }
  }

  /**
   * Hands one outbox prompt to the agent, settling once it is submitted rather than when its turn
   * ends, so the next prompt can follow it into the queue while this one runs.
   */
  async #dispatch(payload: OutboxPayload): Promise<void> {
    const { request, prepare, unsaved } = payload;
    // Only the first try answers for the changes made before it: sent again, the reader has seen that they failed.
    payload.unsaved = undefined;
    await prepare?.();
    // Read at dispatch, not at submit: the previous prompt's request is what makes the agent active.
    if (this.#registry.get(this.active)) {
      try {
        await this.#enqueue(request, unsaved);
      } catch (err) {
        this.#registry.set(this.error, Option.some(parseError(err)));
        throw err;
      }
      return;
    }

    await new Promise<void>((resolve, reject) => {
      void this.request(request, { resolve, reject, unsaved });
    });
  }

  /**
   * Settles once the context changes under way at the call end, with why a prompt must not be sent if one is not saved.
   * Not a rejection, since nothing may be waiting for it yet.
   */
  async #unsavedChange(): Promise<PromptNotSentError | undefined> {
    try {
      await this.context.whenWritten();
      return undefined;
    } catch (error) {
      return new PromptNotSentError({ cause: error });
    }
  }

  /**
   * Initiates a new request via AgentService.
   *
   * `submission` settles once the prompt is submitted (or cannot be), which is long before the turn
   * this resolves after.
   */
  async request(requestProp: ChatRequest, submission?: PromptSubmission): Promise<void> {
    const unsaved = submission?.unsaved ?? this.#unsavedChange();
    if (this.#requestFiber) {
      await this.cancel();
    }

    const attempt: RequestAttempt = { request: requestProp, submitted: false, cancelled: false };
    try {
      this.#attempt = attempt;
      this.#lastRequest = requestProp;
      this.#lastRequestSubmitted = false;
      this.#registry.set(this.error, Option.none());
      this.#setRetryable(false);
      this.#registry.set(this.mcpErrors, []);
      // Set locally: spawning or attaching the agent process happens before it can emit anything, and
      // that resolve is itself part of the wait the reader is watching.
      this.#registry.set(this.activity, { phase: 'starting' });
      this.#registry.set(this.active, true);
      await this.#ensureTurnReview();
      // The agent reads what is bound from the feed, so a connector turned off just before the prompt must be there.
      const notSent = (await unsaved) ?? (await this.#unsavedChange());
      if (attempt.cancelled) {
        // Cancelled before there was a fiber to interrupt.
        submission?.reject(new PromptCancelledError());
        return;
      }
      if (notSent) {
        throw notSent;
      }

      const effect = Effect.gen({ self: this }, function* () {
        // NOTE: Gets or creates a session for the feed.
        log.info('init agent session', {
          feed: Obj.getURI(this._feed),
          model: this._options.model,
          provider: this._options.provider,
        });
        const session = yield* this.#getSession();
        markWork('chat.session-ready');
        // Subscribed before the prompt is submitted, so nothing of this turn needs replaying, and a
        // replay would carry the process's earlier turns.
        yield* this.#forkEphemeralCollector(session, { replay: false });

        log('chat model submitting prompt', { length: requestProp.message.length });
        yield* Agent.sendEvent(this.#promptEvent(session, requestProp));
        markWork('chat.prompt-submitted');
        attempt.submitted = true;
        this.#lastRequestSubmitted = true;
        submission?.resolve();
        log('chat model prompt submitted, waiting for agent', {});

        // Scheduled now rather than after the turn, so the name lands while the agent works.
        yield* this.#nameAfter(requestProp);

        yield* Agent.waitForCompletion(session);
        log.info('session complete');

        this.#flushStreaming();
      });

      this.#requestFiber = this._runtime.runFork(effect.pipe(Effect.provide(this._spaceLayer)));

      // Inspect the fiber's exit so the underlying failure (e.g. "model 'x' not found") is
      // preserved as a clean Error rather than an opaque FiberFailure.
      const exit = await this._runtime.runPromise(Fiber.await(this.#requestFiber));
      if (Exit.isFailure(exit)) {
        if (Cause.hasInterruptsOnly(exit.cause)) {
          // A no-op once submitted: only a prompt stopped on its way to the agent is dropped.
          submission?.reject(new PromptCancelledError());
          this.#discardStreaming();
          return;
        }

        throw EffectEx.causeToError(exit.cause);
      }

      // Any error showing now is a queued prompt's: this request cleared the earlier ones when it started.
      this.#lastRequest = undefined;
      this.#requestFiber = undefined;
    } catch (err) {
      // `EffectEx.causeToError` above unwraps the fiber failure into the underlying error (e.g. an AiError
      // carrying "model 'x' not found"); `parseError` decides what to surface to the user.
      log.error('request failed', { error: err });
      // A no-op once submitted: a turn that fails after its prompt reached the agent did deliver it.
      submission?.reject(err);
      const error = parseError(err);
      this.#registry.set(this.error, Option.some(error));
      // Running an over-quota request again only meets the same limit.
      this.#setRetryable(this.#lastRequest !== undefined && !(error instanceof AiUsageQuotaError));
    } finally {
      log.info('setting active to false');
      this.#registry.set(this.active, false);
      this.#registry.set(this.activity, undefined);
      this.#requestFiber = undefined;
      if (this.#attempt === attempt) {
        this.#attempt = undefined;
      }
    }
  }

  /**
   * Queues a prompt behind the turn already running, instead of starting one.
   *
   * The agent's input queue is feed state, so submitting is durable and ordered: the running turn is
   * left alone and the process takes this prompt up when it settles. {@link request} cannot serve
   * this case — it cancels the in-flight turn to start its own — and the running request's
   * `waitForCompletion` already covers the queued turn, since the agent does not report completion
   * while its queue is non-empty.
   */
  async enqueue(requestProp: ChatRequest): Promise<void> {
    try {
      await this.#enqueue(requestProp);
    } catch (err) {
      log.error('enqueue failed', { error: err });
      this.#registry.set(this.error, Option.some(parseError(err)));
    }
  }

  async #enqueue(requestProp: ChatRequest, unsaved = this.#unsavedChange()): Promise<void> {
    const notSent = (await unsaved) ?? (await this.#unsavedChange());
    if (notSent) {
      throw notSent;
    }
    const error = this.#registry.get(this.error);
    await this._runtime.runPromise(
      Effect.gen({ self: this }, function* () {
        const session = yield* this.#getSession();
        yield* Agent.sendEvent(this.#promptEvent(session, requestProp));
        markWork('chat.prompt-submitted');
        // A chat whose first turn started elsewhere (a delegated agent) is first typed into here.
        yield* this.#nameAfter(requestProp);
      }).pipe(Effect.provide(this._spaceLayer)),
    );
    // The accepted prompt supersedes the failure of an earlier one, but not one raised while it was on its way.
    if (this.#registry.get(this.error) === error) {
      this.#registry.set(this.error, Option.none());
    }
  }

  #setRetryable(retryable: boolean): void {
    this.#canRetry = retryable;
    this.#registry.set(this.retryable, retryable);
  }

  /**
   * Mirrors turns this chat model did not initiate into its own state: active/streaming state is
   * per-chat model ({@link useChatModel} builds one per mount) while the agent process outlives
   * the mount, so a chat remounted mid-turn would otherwise render as idle.
   *
   * Returns a disposer that stops observing.
   */
  adopt(): () => void {
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    void this._runtime
      .runPromise(
        this.#getSession().pipe(
          Effect.flatMap((session) => Effect.map(Agent.running(session), (running) => ({ session, running }))),
          Effect.provide(this._spaceLayer),
        ),
      )
      .then(({ session, running }) => {
        if (disposed) {
          return;
        }

        unsubscribe = this.#registry.subscribe(
          running,
          (running) => {
            if (running) {
              void this.#observe(session);
            }
          },
          // The turn is normally already in flight when a remounted chat gets here.
          { immediate: true },
        );
      })
      .catch((err) => log.warn('failed to attach to agent session', { error: err }));

    return () => {
      disposed = true;
      unsubscribe?.();
      // The collector and its stream subscription outlive the unmount otherwise — one per remount,
      // all feeding atoms nothing reads any more.
      const fiber = this.#observeFiber;
      if (fiber) {
        this.#observeFiber = undefined;
        // A runtime disposed first (the story or app tearing down) has already interrupted the fiber, and rejects.
        this._runtime
          .runPromise(Fiber.interrupt(fiber))
          .catch((err) => log.verbose('observer already stopped with its runtime', { error: err }));
      }
    };
  }

  /**
   * Follows a turn started elsewhere to completion, surfacing its streamed blocks here.
   * A turn this chat model issued is owned by {@link request}, which reports its own errors.
   */
  async #observe(session: Agent.Session): Promise<void> {
    if (this.#requestFiber || this.#observeFiber || this.#registry.get(this.active)) {
      return;
    }

    log.info('observing agent turn', { feed: Obj.getURI(this._feed) });
    try {
      // The conversation has moved past an earlier failure, so a retry would continue this turn instead.
      this.#registry.set(this.error, Option.none());
      this.#setRetryable(false);
      // Attaching is the `starting` phase; the agent's next report names the real one.
      this.#registry.set(this.activity, { phase: 'starting' });
      this.#registry.set(this.active, true);
      const effect = Effect.gen({ self: this }, function* () {
        // Replayed: the turn being adopted is already under way.
        yield* this.#forkEphemeralCollector(session, { replay: true });
        yield* Agent.waitForCompletion(session);
        this.#flushStreaming();
      });

      // Tracked apart from `#requestFiber` so `cancel` keeps meaning "stop the request this chat
      // issued", and so the disposer interrupts only the observer.
      this.#observeFiber = this._runtime.runFork(effect.pipe(Effect.provide(this._spaceLayer)));
      const exit = await this._runtime.runPromise(Fiber.await(this.#observeFiber));
      if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)) {
        throw EffectEx.causeToError(exit.cause);
      }
    } catch (err) {
      // Reported but not surfaced as this chat's error: the mount that issued the turn owns that.
      log.warn('failed to observe agent turn', { error: err });
    } finally {
      this.#registry.set(this.active, false);
      this.#registry.set(this.activity, undefined);
      this.#observeFiber = undefined;
    }
  }

  /** A prompt as an event for the chat's session, or for the fork of it this model shows. */
  #promptEvent(session: Agent.Session, request: ChatRequest): Agent.Event {
    const { sender, thread } = this._options;
    return {
      content: createPromptContent(request),
      target: { kind: 'session', session, ...(thread ? { thread } : {}) },
      ...(sender ? { sender } : {}),
    };
  }

  /**
   * Resolves the agent session for this chat, reusing the process a previous mount left running and
   * spawning one only when there is none.
   */

  #getSession(): Effect.Effect<Agent.Session, never, Agent.Service | Database.Service> {
    return Effect.gen({ self: this }, function* () {
      const chat = this._options.chat?.target;
      if (!chat) {
        // The agent process is bound to a chat; a chat model constructed without one has no
        // conversation to run.
        return yield* Effect.die(new Error('Chat model requires a chat.'));
      }
      const selected = this._options.model;
      if (!chat.session?.model && selected) {
        Obj.update(chat, (chat) => {
          chat.session = { ...chat.session, model: selected };
        });
      }
      // The model is the chat's, so the provider has to be the one that serves THAT model: the
      // configured provider can have moved on since the chat made its selection.
      const model = chat.session?.model ?? selected;
      const location = Agent.sessionLocation(chat);
      yield* Agent.open(chat, {
        provider: model ? providerForModel(model, this._options.provider) : this._options.provider,
        location,
      });
      return chat;
    });
  }

  /**
   * Forks the collector for the session's ephemeral trace events (streaming blocks and MCP
   * failures) as a child of the calling fiber.
   */
  #forkEphemeralCollector(
    session: Agent.Session,
    options: Process.SubscribeEphemeralOptions,
  ): Effect.Effect<void, never, Agent.Service | Database.Service> {
    return Agent.subscribeEphemeral(session, options).pipe(
      Stream.runForEach((message) =>
        Effect.sync(() => {
          for (const event of message.events) {
            // A remote agent's trace is relayed over the swarm, which does not preserve order, so a
            // phase or partial older than one already applied is stale rather than news.
            if (Trace.isOfType(Trace.PartialBlock, event)) {
              // Read before `#isStale` records it: a block can be news for its message yet older than a
              // phase already shown, which it must not turn back into `generating`.
              const current = event.timestamp >= this.#appliedAt;
              if (this.#isStale(event.timestamp, event.data.messageId)) {
                continue;
              }
              const thread = message.meta.thread;
              if (
                thread !== undefined &&
                this.#registry.get(this.#streamedThreads).get(event.data.messageId) !== thread
              ) {
                this.#registry.update(this.#streamedThreads, (threads) =>
                  new Map(threads).set(event.data.messageId, thread),
                );
              }
              this.#handleEphemeralMessage(event.data, event.timestamp, current);
            } else if (Trace.isOfType(Trace.RequestPhase, event)) {
              if (this.#isStale(event.timestamp)) {
                continue;
              }
              this.#registry.set(this.activity, event.data);
            } else if (Trace.isOfType(Trace.McpServerError, event)) {
              this.#handleMcpError(event.data);
            }
          }
        }),
      ),
      Effect.forkChild,
      Effect.asVoid,
    );
  }

  /**
   * Cancels the current request, and reports the request it stopped before the agent took its prompt:
   * that prompt is in no conversation, so only it can go back to the reader as a draft.
   */
  async cancel(): Promise<ChatCancelResult> {
    const attempt = this.#attempt;
    if (attempt) {
      attempt.cancelled = true;
    }
    await EffectEx.runAndForwardErrors(
      Effect.gen({ self: this }, function* () {
        log.info('cancelling request', { fiber: this.#requestFiber });
        if (this.#requestFiber) {
          yield* Fiber.interrupt(this.#requestFiber);
        }
        // Same options as `request`: looked up bare, a differing model/provider/instructions reads as
        // a reconfiguration, which tears down the running process and spawns a replacement purely to
        // terminate it again.
        const session = yield* this.#getSession();
        yield* Agent.terminate(session);
      }).pipe(Effect.provide(this._spaceLayer)),
    );

    this.#requestFiber = undefined;
    this.#discardStreaming();
    this.#registry.set(this.active, false);
    // Read after the interrupt: the fiber may have handed the prompt over while the cancel was on its way.
    return attempt && !attempt.submitted ? { withdrawn: attempt.request } : {};
  }

  /**
   * Retry last failed request.
   */
  async retry(): Promise<void> {
    const request = this.#lastRequest;
    // Only a request that failed can be retried; one still running would be cancelled.
    if (!request || !this.#canRetry) {
      return;
    }

    // A prompt the agent already took up is in its trajectory, so sending it again would show it twice;
    // a hidden prompt wakes the agent to answer it instead.
    if (this.#lastRequestSubmitted) {
      return this.request({ message: RETRY_PROMPT, disposition: 'synthetic' });
    }

    // One sent from the prompt box failed in its outbox row, which is dispatched again in place.
    this.#registry.set(this.error, Option.none());
    this.#setRetryable(false);
    if (!this.#outbox.resend((payload) => payload.request === request)) {
      return this.request(request);
    }
  }

  /**
   * Clears the recorded MCP server errors (e.g. after the user dismisses the warning banner).
   */
  dismissMcpErrors(): void {
    this.#registry.set(this.mcpErrors, []);
  }

  /**
   * Update the current chat's name.
   */
  async updateName(chat: Agent.Session): Promise<void> {
    const spaceId = Obj.getDatabase(chat)?.spaceId;
    if (!spaceId) {
      return;
    }
    EffectEx.unwrapExit(
      await this._runtime.runPromiseExit(
        Operation.invoke(AssistantOperation.UpdateChatName, { chat }, { spaceId }).pipe(
          Effect.provide(this._spaceLayer),
        ),
      ),
    );
  }

  /**
   * Whether a trace event is older than one already applied (per message for a streamed block, whose
   * text is the whole reply so far), recording it as the newest when it is not.
   */
  #isStale(timestamp: number, messageId?: string): boolean {
    const appliedAt = messageId === undefined ? this.#appliedAt : (this.#appliedAtByMessage.get(messageId) ?? 0);
    if (timestamp < appliedAt) {
      return true;
    }
    this.#appliedAt = Math.max(this.#appliedAt, timestamp);
    if (messageId !== undefined) {
      this.#appliedAtByMessage.set(messageId, timestamp);
    }
    return false;
  }

  /**
   * Handles an ephemeral message from the agent process.
   * Both pending and completed blocks arrive here. Completed blocks are deduped
   * against messages already written to the feed queue to handle the race between
   * ephemeral delivery and feed replication.
   */
  #handleEphemeralMessage(event: Trace.PayloadType<typeof Trace.PartialBlock>, timestamp: number, current: boolean) {
    // Content arriving is what "generating" means, and deriving it here keeps it out of the agent's
    // streaming pipeline, where the extra yield a trace write costs is observable to the turn's
    // tools. A tool call the agent reports supersedes it for as long as the tool runs.
    if (current) {
      this.#registry.set(this.activity, { phase: 'generating' });
    }

    const isPending = event.block.pending;
    const message = Obj.make(Message.Message, {
      id: event.messageId,
      // The agent's time, not the arrival time: the relay can deliver blocks out of order.
      created: new Date(timestamp).toISOString(),
      sender: { role: event.role },
      blocks: [event.block],
    });

    if (isPending) {
      if (this.#finalizedIds.has(event.messageId)) {
        return;
      }
      this.#registry.update(this.#streaming, (streaming) => {
        const idx = streaming.findIndex((existing) => existing.id === event.messageId);
        if (idx >= 0) {
          const updated = [...streaming];
          updated[idx] = message;
          return updated;
        }
        return [...streaming, message];
      });
    } else {
      this.#finalizedIds.add(event.messageId);
      this.#registry.update(this.#streaming, (streaming) => streaming.filter((existing) => existing.id !== message.id));
      this.#registry.update(this.#pending, (pending) => {
        if (pending.some((existing) => existing.id === message.id)) {
          return pending;
        }
        return [...pending, message];
      });
    }
  }

  /**
   * Records a per-server MCP failure, deduped by url+protocol so repeat misconfigurations
   * across turns do not spam the UI.
   */
  #handleMcpError(event: Trace.PayloadType<typeof Trace.McpServerError>) {
    log.warn('MCP server error', event);
    this.#registry.update(this.mcpErrors, (errors) => {
      if (errors.some((existing) => existing.url === event.url && existing.protocol === event.protocol)) {
        return errors;
      }
      return [...errors, event];
    });
  }

  /**
   * Drop in-flight streaming messages (cancel/interrupt — partial blocks are discarded).
   */
  #discardStreaming() {
    this.#registry.set(this.#streaming, []);
    this.#registry.set(this.activity, undefined);
    this.#finalizedIds.clear();
    this.#resetApplied();
  }

  /**
   * Move remaining streaming messages to pending (called when agent completes).
   */
  #flushStreaming() {
    // The activity line is left to the settle that clears `active`: cleared here, it would vanish a tick
    // before the turn reads as finished.
    const remaining = this.#registry.get(this.#streaming);
    if (remaining.length > 0) {
      this.#registry.update(this.#pending, (pending) => [...pending, ...remaining]);
      this.#registry.set(this.#streaming, []);
    }
    this.#finalizedIds.clear();
    this.#resetApplied();
  }

  #resetApplied() {
    this.#appliedAt = 0;
    this.#appliedAtByMessage.clear();
  }

  /**
   * Binds the turn-review skill before a request while the user is opted in; its background
   * end-request hook does the review, so nothing here waits on it. Left bound after an opt-out,
   * since the hook re-checks the setting.
   */
  async #ensureTurnReview(): Promise<void> {
    if (!this._options.reportStruggles) {
      return;
    }
    // An opening session has yet to read what the feed binds, so the skill would look missing.
    await this.context.whenRead();
    const bound = this.context.getSkills().some((skill) => Obj.getMeta(skill).key === TurnReviewSkill.key);
    if (!bound) {
      await this.context.bind({ skills: [Ref.fromURI(Skill.registryURI(TurnReviewSkill.key))] });
    }
  }

  /**
   * Schedules a detached rename of a chat that has no name yet, after a prompt a person sent. A
   * synthetic prompt is system-generated, so it would name the chat after a report nobody wrote.
   */
  #nameAfter(request: ChatRequest): Effect.Effect<void, never, Operation.Service> {
    const chat = this._options.chat?.target;
    if (!chat || chat.name || this.#nameScheduled || request.disposition === 'synthetic') {
      return Effect.void;
    }

    const spaceId = Obj.getDatabase(chat)?.spaceId;
    if (!spaceId) {
      return Effect.void;
    }

    this.#nameScheduled = true;
    log.info('scheduling chat name update');
    return Operation.schedule(AssistantOperation.UpdateChatName, { chat, prompt: request.message }, { spaceId });
  }
}

export type ChatModelState = Pick<
  ChatModel,
  'streaming' | 'active' | 'thread' | 'trajectory' | 'error' | 'retryable' | 'mcpErrors' | 'activity'
>;

const idleChatModelState: ChatModelState = {
  streaming: Atom.make(false),
  active: Atom.make(false),
  thread: Atom.make<ThreadProjection>(EMPTY_THREAD),
  trajectory: Atom.make<TrajectoryView>(EMPTY_VIEW),
  error: Atom.make<Option.Option<Error>>(Option.none()),
  retryable: Atom.make(false),
  mcpErrors: Atom.make<readonly Trace.PayloadType<typeof Trace.McpServerError>[]>([]),
  activity: Atom.make<Trace.PayloadType<typeof Trace.RequestPhase> | undefined>(undefined),
};

export const getChatModelState = (chatModel: ChatModel | undefined): ChatModelState => chatModel ?? idleChatModelState;
