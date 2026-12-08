//
// Copyright 2023 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import type * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import type * as Atom from 'effect/reactivity/Atom';
import * as Schema from 'effect/Schema';

import { Annotation, DXN, Feed, Obj, type Query, QueryAST, Ref, Type } from '@dxos/echo';
import { OptionsAnnotationId } from '@dxos/echo/Format';
import * as SchemaAST from '@dxos/effect/SchemaAST';

import type { TriggerDisabledError, TriggerNotResettableError } from '../errors.ts';
import * as Operation from '../Operation.ts';
import type * as TriggerEvent from './TriggerEvent.ts';

/**
 * Type discriminator for TriggerType.
 * Every spec has a type field of type TriggerKind that we can use to understand which type we're working with.
 * https://www.typescriptlang.org/docs/handbook/2/narrowing.html#discriminated-unions
 */
export const Kinds = ['email', 'feed', 'direct', 'subscription', 'timer', 'webhook'] as const;
export type Kind = (typeof Kinds)[number];

const kindLiteralAnnotations = { title: 'Kind' };

export const EmailSpec = Schema.Struct({
  kind: Schema.Literal('email').annotate(kindLiteralAnnotations),
});
export type EmailSpec = Schema.Schema.Type<typeof EmailSpec>;

/**
 * Construct an Email trigger spec.
 */
export const specEmail = (): EmailSpec => ({ kind: 'email' });

// TODO(wittjosiah): Remove. Migrate to Subscription triggers once EDGE supports them for feed queries.
export const FeedSpec = Schema.Struct({
  kind: Schema.Literal('feed').annotate(kindLiteralAnnotations),
  feed: Schema.optional(Ref.Ref(Feed.Feed).annotate({ title: 'Feed' })),
  /**
   * Consecutive feed items delivered per invocation, as `event.items` in feed order; one when unset.
   * The last batch of a read is short rather than waiting for the feed to fill it.
   */
  batchSize: Schema.optional(
    Schema.Number.annotate({
      title: 'Batch size',
      description: 'Feed items delivered per invocation.',
    }),
  ),
});
export type FeedSpec = Schema.Schema.Type<typeof FeedSpec>;

/**
 * Construct a Feed trigger spec from a Feed object.
 */
export const specFeed = (feed: Feed.Feed, options: { batchSize?: number } = {}): FeedSpec => ({
  kind: 'feed',
  feed: Ref.make(feed),
  ...(options.batchSize !== undefined && { batchSize: options.batchSize }),
});

/** Upper bound on {@link FeedSpec.batchSize}: the batch is read in one query and held in one invocation's input. */
export const MAX_FEED_BATCH_SIZE = 100;

/**
 * Feed items per invocation for a feed trigger: its `batchSize`, clamped to `[1, MAX_FEED_BATCH_SIZE]`.
 */
export const feedBatchSize = (spec: FeedSpec): number => {
  const size = Math.floor(spec.batchSize ?? 1);
  return Number.isFinite(size) ? Math.min(MAX_FEED_BATCH_SIZE, Math.max(1, size)) : 1;
};

/**
 * Subscription.
 */
export const SubscriptionSpec = Schema.Struct({
  kind: Schema.Literal('subscription').annotate(kindLiteralAnnotations),

  // TODO(burdon): Issue.
  query: Schema.Struct({
    raw: Schema.optional(Schema.String.annotate({ title: 'Query' })),
    ast: QueryAST.Query,
  }),

  options: Schema.optional(
    Schema.Struct({
      // Watch changes to object (not just creation).
      deep: Schema.optional(Schema.Boolean.annotate({ title: 'Nested' })),
      // Debounce changes (delay in ms).
      delay: Schema.optional(Schema.Number.annotate({ title: 'Delay' })),
    }).annotate({ title: 'Options' }),
  ),
});
export type SubscriptionSpec = Schema.Schema.Type<typeof SubscriptionSpec>;

/**
 * Construct a Subscription trigger spec from a Query object.
 */
export const specSubscription = (
  query: Query.Query<any>,
  options?: { deep?: boolean; delay?: number },
): SubscriptionSpec => ({
  kind: 'subscription',
  query: {
    ast: query.ast,
  },
  options: options
    ? {
        deep: options.deep,
        delay: options.delay,
      }
    : undefined,
});

/**
 * Direct invocation only; never scheduled by the dispatcher (invoked on demand by a caller).
 */
export const DirectSpec = Schema.Struct({
  kind: Schema.Literal('direct').annotate(kindLiteralAnnotations),
});
export type DirectSpec = Schema.Schema.Type<typeof DirectSpec>;

/**
 * Construct a Direct trigger spec.
 */
export const specDirect = (): DirectSpec => ({ kind: 'direct' });

/**
 * Cron timer.
 */
export const TimerSpec = Schema.Struct({
  kind: Schema.Literal('timer').annotate(kindLiteralAnnotations),
  cron: Schema.String.annotate({
    title: 'Cron',
    [SchemaAST.ExamplesAnnotationId]: ['0 0 * * *'],
  }),
});
export type TimerSpec = Schema.Schema.Type<typeof TimerSpec>;

/**
 * Construct a Timer trigger spec from a cron string.
 */
export const specTimer = (cron: string): TimerSpec => ({ kind: 'timer', cron });

/**
 * Webhook.
 */
export const WebhookSpec = Schema.Struct({
  kind: Schema.Literal('webhook').annotate(kindLiteralAnnotations),
  method: Schema.optional(
    Schema.String.annotate({
      title: 'Method',
      [OptionsAnnotationId]: ['GET', 'POST'],
    }),
  ),
  port: Schema.optional(
    Schema.Number.annotate({
      title: 'Port',
    }),
  ),
});
export type WebhookSpec = Schema.Schema.Type<typeof WebhookSpec>;

/**
 * Construct a Webhook trigger spec from a method and port.
 */
export const specWebhook = (opts?: { method?: string; port?: number }): WebhookSpec => ({
  kind: 'webhook',
  method: opts?.method,
  port: opts?.port,
});

/**
 * Trigger schema.
 */
export const Spec = Schema.Union([EmailSpec, FeedSpec, DirectSpec, SubscriptionSpec, TimerSpec, WebhookSpec]).annotate({
  title: 'Trigger',
});
export type Spec = Schema.Schema.Type<typeof Spec>;

/**
 * Forms the input data passed to the function.
 * Must match the function's input schema.
 *
 * @example
 * {
 *   item: '{{event.item}}',
 *   instructions: 'Summarize and perform entity-extraction'
 *   mailbox: { '/': 'echo://AAA/ZZZ' }
 * }
 */
export const InputTemplate = Schema.Record(Schema.String, Schema.Any);

/**
 * Function trigger.
 * Runnable is invoked with the `payload` passed as input data.
 * The event that fires the trigger is available in the runnable context.
 */
export class Trigger extends Type.makeObject<Trigger>(DXN.make('org.dxos.type.trigger', '0.1.0'))(
  Schema.Struct({
    /**
     * Operation to invoke: a registry record or a `Script` object ({@link Operation.Operation}).
     * Wired programmatically (see plugin-routine's `wireTriggers`); not user-editable, so hidden from forms.
     */
    runnable: Ref.Ref(Operation.Operation).pipe(
      Schema.annotate({ title: 'Runnable' }),
      Annotation.FormInputAnnotation.set(false),
      Schema.optional,
    ),

    spec: Spec.pipe(Schema.optional),

    enabled: Schema.Boolean.pipe(Schema.optional),

    /**
     * Runs this trigger on the edge rather than locally.
     * When unset, the trigger runs locally on the client.
     */
    remote: Schema.Boolean.pipe(Schema.annotate({ title: 'Remote' }), Schema.optional),

    concurrency: Schema.Number.pipe(
      Schema.annotate({
        title: 'Concurrency',
        default: 1,
        description: 'Maximum number of concurrent invocations of the trigger.',
      }),
      Annotation.FormInputAnnotation.set(false),
      Schema.optional,
    ),

    /**
     * Only used for workflowSchema.
     * Specifies the input node in the circuit.
     * @deprecated Remove and enforce a single input node in all compute graphSchema.
     */
    inputNodeId: Schema.String.pipe(
      Schema.annotate({ title: 'Input Node ID' }),
      Annotation.FormInputAnnotation.set(false),
      Schema.optional,
    ),

    /**
     * Passed as the input data to the runnable.
     */
    input: InputTemplate.pipe(Annotation.FormInputAnnotation.set(false), Schema.optional),
  }).pipe(Annotation.IconAnnotation.set({ icon: 'ph--lightning--regular', hue: 'yellow' })),
) {}

export const make = (props: Obj.MakeProps<typeof Trigger>) => Obj.make(Trigger, props);

/**
 * Checks if a trigger having this spec can be manually invoked (a `direct` or `timer` trigger).
 */
export const isManuallyInvokable = (spec?: Spec): boolean => spec?.kind === 'direct' || spec?.kind === 'timer';

/**
 * Runtime state of a trigger.
 */
export interface State {
  /**
   * Reference to the trigger object.
   */
  readonly trigger: Ref.Ref<Trigger>;

  /**
   * Where is this trigger running.
   */
  readonly environment: 'edge' | 'local';

  /**
   * Next scheduled cron execution. Set only for `timer` triggers.
   */
  readonly nextExecution?: Date;

  /**
   * Time until which scheduled invocations of this trigger are skipped after a genuine failure.
   * Applies to all trigger kinds. Manual {@link TriggerDispatcher.invokeTrigger} calls bypass it.
   */
  readonly cooldownUntil?: Date;

  /**
   * Pending re-invocation requested via {@link Operation.runAgain} ({@link RunAgainError}).
   * Retries are drained at the tail of the invocation queue, ordered by `enqueuedAt`.
   */
  readonly retry?: {
    /**
     * Event to replay on the retry. Re-running is assumed safe with the same input.
     */
    readonly event: TriggerEvent.TriggerEvent;

    /**
     * Monotonic sequence number used to order pending retries FIFO at the tail of the queue.
     */
    readonly enqueuedAt: number;
  };

  /**
   * Result of the most recent invocation of this trigger.
   */
  readonly lastResult: Exit.Exit<unknown> | null;
}

export interface InvokeOptions {
  trigger: Trigger;
  event: TriggerEvent.TriggerEvent;
}

export interface ResetOptions {
  trigger: Trigger;
}

/**
 * Observes and invokes the triggers registered with the dispatchers (local and edge).
 */
export interface Manager {
  /**
   * Triggers actively registered in the dispatcher.
   * Could contain entries for both local and edge triggers, but only the edge ones are actually running.
   */
  readonly triggers: Atom.Atom<readonly State[]>;

  readonly localDispatcherEnabled: boolean;

  /**
   * Invoke a trigger.
   * Available only for direct and timer triggers.
   * Invocation respects the trigger's concurrency limit.
   * Fails with {@link TriggerDisabledError} for a trigger that is switched off.
   */
  readonly invokeTrigger: (options: InvokeOptions) => Effect.Effect<void, TriggerDisabledError>;

  /**
   * Rewind a feed trigger to the start of its feed, so every item is delivered again (e.g. after an
   * extractor's prompt or model changes). Writes `Feed.START` to the trigger's cursor in ECHO, local or remote: the
   * dispatcher that runs the trigger reads it there. A reset made while a batch that started from `Feed.START` is in
   * flight is lost, since that batch's advance sees the cursor it started from: that batch's items keep the result they
   * got before the reset, so reset again once it finishes.
   * Fails with {@link TriggerNotResettableError} for a trigger that is not a feed trigger.
   */
  readonly resetTrigger: (options: ResetOptions) => Effect.Effect<void, TriggerNotResettableError>;

  /**
   * Run a local feed trigger now on the next batch after its cursor, moving the cursor past it as a fire
   * does, whether or not the trigger is switched on. Does nothing when no item is waiting, and for a
   * trigger that keeps no cursor here (another kind, or a remote one).
   */
  readonly runPending: (options: ResetOptions) => Effect.Effect<void>;
}

/**
 * Service providing the {@link Manager}.
 */
export class ManagerService extends Context.Service<ManagerService, Manager>()(
  '@dxos/compute/Trigger.ManagerService',
) {}

export { TriggerDisabledError, TriggerNotResettableError, TriggerStateNotFoundError } from '../errors.ts';
