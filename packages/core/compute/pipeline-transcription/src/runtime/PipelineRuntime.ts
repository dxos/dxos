//
// Copyright 2026 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import { pipe } from 'effect/Function';
import * as Stream from 'effect/Stream';

import { DXN } from '@dxos/echo';
import { log } from '@dxos/log';
import { Pipeline, Stage as PipelineStage } from '@dxos/pipeline';
import { Transcript } from '@dxos/types';

import {
  type EntityLookup,
  type Stage,
  type StageConfig,
  type StageContext,
  type TranscriptEvent,
} from '../types/index.ts';
import { resolveModel } from './model-routing.ts';

/** Upper bound on retained utterances; bounds memory for long sessions (stages slice their own window). */
const MAX_WINDOW = 128;

/** Backpressure lag (in chunks) the broadcast driver may run ahead of the slowest branch. */
const BROADCAST_BUFFER = 128;

/** Appends what a stage learned to wherever the transcript is kept; never called with nothing. */
export type CommitFn = (annotations: readonly Transcript.Annotation[]) => Effect.Effect<void>;

/**
 * Outcome reported per stage invocation. The `sliding`/`dropping` overflow model has no fiber-level
 * signal for stale work, so only `committed` and `error` are reported (the previous fiber-based
 * runtime also surfaced `interrupted`/`skipped`).
 */
export type StageOutcome = 'committed' | 'error';

export type TelemetryEvent = {
  readonly stageId: string;
  readonly model: DXN.DXN;
  readonly trigger: TranscriptEvent['kind'];
  readonly durationMs: number;
  readonly outcome: StageOutcome;
};

export type RunOptions = {
  /** The continuous transcript event stream (ASR source or a scripted fixture). */
  readonly source: Stream.Stream<TranscriptEvent>;
  /** Ordered stages to run. */
  readonly stages: readonly Stage<any, any>[];
  /** Sink for stage outputs (in-memory capture in tests; ECHO dispatcher in production). */
  readonly commit: CommitFn;
  /** Entity-reference resolver injected into each stage context (backend-agnostic). */
  readonly lookup?: EntityLookup;
  /** Per-stage configuration (enabled / model / window). Absent → stage runs with its defaults. */
  readonly configs?: readonly StageConfig[];
  /** Default model when neither config nor stage specifies one. */
  readonly presetDefault?: DXN.DXN;
  /** Optional telemetry sink (drives the testbench). */
  readonly onTelemetry?: (event: TelemetryEvent) => void;
};

/** The utterances a stage is invoked over. */
type Slice = readonly Transcript.Utterance[];

/** What the stages of one run have annotated so far, so each sees the others' work and its own. */
type Annotations = Transcript.Annotation[];

/**
 * Private bridge between this module's plain `StageContext` object and `@dxos/pipeline`'s
 * Requirements-based `Stage`. Not part of any public contract: stage authors (see `Stage.ts`) keep
 * receiving `ctx: StageContext` as an explicit parameter; only this module's internal wiring into
 * `@dxos/pipeline` goes through Effect's Context/Layer mechanism.
 */
class StageContextService extends Context.Service<StageContextService, StageContext>()(
  '@dxos/pipeline-transcription/StageContextService',
) {}

const triggerMatches = (stage: Stage<any, any>, kind: TranscriptEvent['kind']): boolean =>
  (stage.trigger === 'per-utterance' && kind === 'utterance') ||
  (stage.trigger === 'on-silence' && kind === 'silence') ||
  (stage.trigger === 'periodic' && kind === 'tick');

const triggerKind = (stage: Stage<any, any>): TranscriptEvent['kind'] =>
  stage.trigger === 'per-utterance' ? 'utterance' : stage.trigger === 'on-silence' ? 'silence' : 'tick';

/**
 * Per-stage window + trigger, as a `@dxos/pipeline` stage. Maintains this branch's own rolling
 * window (utterances appended, capped at {@link MAX_WINDOW}) and emits the window slice on events matching
 * the stage's trigger; otherwise it filters the item out, so a non-triggering event never reaches
 * {@link runStage}.
 */
const windowTrigger = (
  stage: Stage<any, any>,
  config: StageConfig | undefined,
): PipelineStage.Stage<TranscriptEvent, Slice> => {
  const blocks = config?.window?.blocks ?? stage.window?.blocks;
  return (input) =>
    input.pipe(
      Stream.mapAccum(
        (): Slice => [],
        (window, event) => {
          const next = event.kind === 'utterance' ? [...window, event.utterance].slice(-MAX_WINDOW) : window;
          const slice = triggerMatches(stage, event.kind) ? (blocks ? next.slice(-blocks) : next) : undefined;
          return [next, slice === undefined ? [] : [slice]] as const;
        },
      ),
    );
};

/**
 * Runs the stage over a triggered slice, as its annotations show it now. Per-stage `overflow`
 * enforces concurrency: `latest-wins → sliding` (a newer slice replaces the queued one), `skip-if-busy
 * → dropping` (new slices dropped while a run is in flight). Neither interrupts the in-flight run —
 * errors are logged + reported and swallowed (emit `undefined` → no commit), as before.
 */
const runStage = (
  stage: Stage<any, any>,
  config: StageConfig | undefined,
  presetDefault: DXN.DXN | undefined,
  annotations: Annotations,
  onTelemetry?: (event: TelemetryEvent) => void,
): PipelineStage.Stage<Slice, readonly Transcript.Annotation[], never, StageContextService> => {
  const model = resolveModel(config, stage, presetDefault);
  const trigger = triggerKind(stage);
  return PipelineStage.map(
    stage.id,
    (slice: Slice) =>
      Effect.gen(function* () {
        const context = yield* StageContextService;
        const started = yield* Effect.sync(() => Date.now());
        const window = Transcript.toLines([...slice, ...annotations]).filter((line) => line._tag === 'utterance');
        const input = stage.select ? stage.select(window) : { window };
        const added = yield* stage.run(input, context);
        annotations.push(...added);
        const durationMs = (yield* Effect.sync(() => Date.now())) - started;
        onTelemetry?.({ stageId: stage.id, model, trigger, durationMs, outcome: 'committed' });
        return added.length > 0 ? added : undefined;
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.sync(() => {
            log.catch(Cause.squash(cause));
            onTelemetry?.({ stageId: stage.id, model, trigger, durationMs: 0, outcome: 'error' });
            return undefined;
          }),
        ),
      ),
    { overflow: stage.concurrency === 'latest-wins' ? 'sliding' : 'dropping', bufferSize: 1 },
  );
};

/**
 * Drive each stage's discrete invocations off the event stream. Stages are peers, not a chain: the
 * event stream is broadcast to one `@dxos/pipeline` per enabled stage (each with its own window,
 * trigger, and overflow), all committing to a shared sink. Resolves once the source ends and every
 * branch has drained.
 */
const run = (options: RunOptions): Effect.Effect<void> =>
  Effect.scoped(
    Effect.gen(function* () {
      const { source, stages, commit, lookup, configs, presetDefault, onTelemetry } = options;
      const configFor = (id: string): StageConfig | undefined => configs?.find((config) => config.id === id);
      const enabled = stages.filter((stage) => configFor(stage.id)?.enabled ?? true);
      if (enabled.length === 0) {
        return yield* Stream.runDrain(source);
      }

      // Isolate commit failures per write: a failed commit must not fail its branch (which, under the
      // unbounded `Effect.forEach`, would interrupt the sibling branches). Log and drop instead.
      const sink: Pipeline.Sink<readonly Transcript.Annotation[]> = (annotations) =>
        commit(annotations).pipe(Effect.catchCause((cause) => Effect.sync(() => log.catch(Cause.squash(cause)))));
      const annotations: Annotations = [];
      const branches = yield* source.pipe(Stream.broadcastN({ n: enabled.length, capacity: BROADCAST_BUFFER }));

      yield* Effect.forEach(
        branches,
        (branch, index) => {
          const stage = enabled[index];
          const config = configFor(stage.id);
          const context: StageContext = { lookup, model: resolveModel(config, stage, presetDefault) };
          return pipe(
            branch,
            windowTrigger(stage, config),
            runStage(stage, config, presetDefault, annotations, onTelemetry),
            Pipeline.run({ sink }),
            Effect.provideService(StageContextService, context),
          );
        },
        { concurrency: 'unbounded', discard: true },
      );
    }),
  );

export const PipelineRuntime = Object.freeze({ run });
