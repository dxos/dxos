//
// Copyright 2026 DXOS.org
//

import * as AiError from 'effect/ai/AiError';
import type * as Cause from 'effect/Cause';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import type * as Layer from 'effect/Layer';
import * as Queue from 'effect/Queue';
import * as Stream from 'effect/Stream';

import { type AiModelNotAvailableError, TranscriptionModel, TranscriptionProtocol } from '@dxos/ai';
import { Trigger } from '@dxos/async';
import { Resource } from '@dxos/context';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import { type CreateTranscriber, type Transcriber, type TranscriberCallbacks } from '@dxos/pipeline-transcription';
import { type Transcript } from '@dxos/types';

import { type PcmCapture, startPcmCapture } from './pcm-capture.ts';

export type TranscriptionModelLayer = Layer.Layer<TranscriptionModel.TranscriptionModel, AiModelNotAvailableError>;

export type DirectTranscriberOptions = {
  /** Starts delivering 16 kHz mono samples in [-1, 1]. */
  capture: (onSamples: (samples: Float32Array) => void) => Promise<PcmCapture>;
  model: TranscriptionModelLayer;
};

/** Audio kept while disconnected; the oldest is dropped first. */
const QUEUE_MS = 15_000;

/** Failed connections in a row that end the session. */
const MAX_FAILURES = 3;

const RECONNECT_DELAY_MS = 500;

/** Upper bound on how long {@link Transcriber.flush} waits to be connected, when it has speech still to send. */
const CONNECT_TIMEOUT_MS = 10_000;

/** Upper bound on how long {@link Transcriber.flush} then waits for the model's last words. */
const FLUSH_TIMEOUT_MS = 3_000;

const SAMPLES_PER_MS = TranscriptionModel.SAMPLE_RATE / 1_000;

const QUEUE_FRAMES = Math.ceil((QUEUE_MS * SAMPLES_PER_MS) / TranscriptionProtocol.FRAME_SAMPLES);

type Frame = {
  readonly samples: TranscriptionModel.PcmAudio;
  /** Of the first sample, on the session's clock. */
  readonly at: number;
};

/** What is heard between a `start` and a `stop`; each is a stream of its own, so nothing is billed in between. */
type Take = {
  readonly frames: Queue.Queue<Frame, Cause.Done>;
  /** Completed to stop waiting for the model's last words. */
  readonly abandoned: Deferred.Deferred<void>;
  frame: TranscriptionModel.PcmAudio;
  filled: number;
  /** Start of `frame` on the session's clock; unset until audio is heard. */
  at?: number;
};

/** Builds the direct transcriber for a track: its audio goes straight to `model`, with no call. */
export const createDirectTranscriber =
  ({
    audioStreamTrack,
    model,
  }: {
    audioStreamTrack: MediaStreamTrack;
    model: TranscriptionModelLayer;
  }): CreateTranscriber =>
  (callbacks) =>
    new DirectTranscriber({ capture: (onSamples) => startPcmCapture(audioStreamTrack, onSamples), model }, callbacks);

/**
 * Live transcription over a {@link TranscriptionModel}. What is heard before the model is connected, or while it is
 * reconnected, is queued and sent as soon as it can be.
 */
export class DirectTranscriber extends Resource implements Transcriber {
  readonly #options: DirectTranscriberOptions;
  readonly #callbacks: TranscriberCallbacks;
  /** Takes are transcribed one at a time, so a new one waits for the last words of the one before. */
  readonly #takes: Queue.Queue<Take> = Effect.runSync(Queue.unbounded<Take>());
  readonly #outstanding = new Set<Take>();
  readonly #idle = new Trigger();
  readonly #connected = new Trigger();

  #startedAt?: number;
  #capture?: PcmCapture;
  #session?: Fiber.Fiber<void>;
  /** Set only while {@link open} waits for the first connection. */
  #opening?: Trigger;
  /** The take being heard. */
  #take?: Take;
  #ended = false;
  #isConnected = false;
  /** The utterance delivered as a partial and not finalised yet. */
  #pending?: Transcript.Utterance;
  #delivery: Promise<void> = Promise.resolve();

  constructor(options: DirectTranscriberOptions, callbacks: TranscriberCallbacks) {
    super();
    this.#options = options;
    this.#callbacks = callbacks;
    this.#idle.wake();
  }

  get startedAt(): number | undefined {
    return this.#startedAt;
  }

  protected override async _open(): Promise<void> {
    this.#capture = await this.#options.capture((samples) => this.#hear(samples));
    // Waited for before the session runs, since a model may answer at once.
    this.#opening = this.#outstanding.size > 0 ? new Trigger() : undefined;
    const opened = this.#opening?.wait();
    this.#session = Effect.runFork(
      Queue.take(this.#takes).pipe(
        Effect.flatMap((take) => this.#transcribe(take)),
        Effect.forever,
      ),
    );
    try {
      await opened;
    } catch (err) {
      await this.#release();
      throw err;
    } finally {
      this.#opening = undefined;
    }
  }

  protected override async _close(): Promise<void> {
    await this.#release();
  }

  start(): void {
    if (this.#take || this.#ended) {
      return;
    }
    const take: Take = {
      frames: Effect.runSync(Queue.sliding<Frame, Cause.Done>(QUEUE_FRAMES)),
      abandoned: Deferred.makeUnsafe<void>(),
      frame: new Int16Array(TranscriptionProtocol.FRAME_SAMPLES),
      filled: 0,
    };
    this.#take = take;
    this.#outstanding.add(take);
    this.#idle.reset();
    Queue.offerUnsafe(this.#takes, take);
  }

  stop(): void {
    const take = this.#take;
    this.#take = undefined;
    if (take) {
      if (take.filled > 0) {
        this.#offer(take);
      }
      Queue.endUnsafe(take.frames);
    }
  }

  async flush(): Promise<void> {
    this.stop();
    try {
      if (!this.#isConnected) {
        await Promise.race([this.#connected.wait({ timeout: CONNECT_TIMEOUT_MS }), this.#idle.wait()]);
      }
      await this.#idle.wait({ timeout: FLUSH_TIMEOUT_MS });
    } catch {
      log.info('transcription flush timed out waiting for the last words');
      this.#finalizePending();
      this.#abandon();
    }
    await this.#delivery;
  }

  abort(): void {
    this.#pending = undefined;
    this.#abandon();
  }

  #abandon(): void {
    for (const take of this.#outstanding) {
      if (take !== this.#take) {
        Effect.runSync(Deferred.succeed(take.abandoned, undefined));
      }
    }
  }

  async #release(): Promise<void> {
    this.stop();
    const session = this.#session;
    const capture = this.#capture;
    this.#session = undefined;
    this.#capture = undefined;
    if (session) {
      await EffectEx.runPromise(Fiber.interrupt(session));
    }
    this.#setConnected(false);
    this.#outstanding.clear();
    this.#idle.wake();
    await capture?.stop();
  }

  #hear(samples: Float32Array): void {
    const take = this.#take;
    if (!take) {
      return;
    }
    const heardAt = Date.now() - samples.length / SAMPLES_PER_MS;
    this.#startedAt ??= heardAt;
    take.at ??= heardAt - this.#startedAt;
    for (const sample of samples) {
      take.frame[take.filled++] = Math.max(-1, Math.min(1, sample)) * 0x7fff;
      if (take.filled === take.frame.length) {
        this.#offer(take);
      }
    }
  }

  #offer(take: Take): void {
    const at = take.at ?? 0;
    Queue.offerUnsafe(take.frames, { samples: take.frame.slice(0, take.filled), at });
    take.at = at + take.filled / SAMPLES_PER_MS;
    take.filled = 0;
  }

  /** Runs a take to its last word, reconnecting when the model is lost. */
  #transcribe(take: Take): Effect.Effect<void> {
    return this.#connectUntilDone(take).pipe(
      Effect.raceFirst(Deferred.await(take.abandoned)),
      Effect.ensuring(
        Effect.sync(() => {
          this.#setConnected(false);
          this.#outstanding.delete(take);
          this.#opening?.wake();
          if (this.#outstanding.size === 0) {
            this.#idle.wake();
          }
        }),
      ),
    );
  }

  #connectUntilDone(take: Take): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      let failures = 0;
      // A take is done once nothing is left to send; one that never heard anything needs no connection.
      while (take.frames.state._tag !== 'Done') {
        let connected = false;
        const error = yield* this.#stream(take, () => {
          connected = true;
        }).pipe(Effect.match({ onFailure: (error) => error, onSuccess: () => undefined }));
        this.#setConnected(false);
        // Text already shown is not lost with the connection.
        this.#finalizePending();
        if (!error) {
          return;
        }

        failures = connected ? 0 : failures + 1;
        const retryable = AiError.isAiError(error) && error.isRetryable;
        log.info('transcription model lost', { error, failures, retryable });
        if (this.#opening) {
          this.#end();
          this.#opening.throw(error);
          return;
        }
        if (!retryable || failures >= MAX_FAILURES) {
          this.#end();
          this.#callbacks.onEnded?.(error.message);
          return;
        }
        yield* Effect.sleep(RECONNECT_DELAY_MS * 2 ** failures);
      }
    });
  }

  /** One connection to the model. */
  #stream(take: Take, onConnected: () => void): Effect.Effect<void, AiError.AiError | AiModelNotAvailableError> {
    // The model counts from the first sample it is sent, which after a reconnect is not the take's first.
    let origin: number | undefined;
    const audio = Stream.fromQueue(take.frames).pipe(
      Stream.map(({ samples, at }) => {
        origin ??= at;
        return samples;
      }),
    );
    const onReady = Effect.sync(() => {
      onConnected();
      this.#setConnected(true);
      this.#opening?.wake();
    });
    return TranscriptionModel.stream(audio, { onReady }).pipe(
      Stream.runForEach((utterance) => Effect.sync(() => this.#deliver(shift(utterance, origin ?? 0)))),
      Effect.provide(this.#options.model),
    );
  }

  /** Ends the session for good: nothing more is heard. */
  #end(): void {
    this.#ended = true;
    this.stop();
  }

  #setConnected(connected: boolean): void {
    if (this.#isConnected === connected) {
      return;
    }
    this.#isConnected = connected;
    if (connected) {
      this.#connected.wake();
    } else {
      this.#connected.reset();
    }
    this.#callbacks.onConnectedChange?.(connected);
  }

  #finalizePending(): void {
    if (this.#pending) {
      this.#deliver({ ...this.#pending, final: true });
    }
  }

  #deliver(utterance: Transcript.Utterance): void {
    this.#pending = utterance.final ? undefined : utterance;
    this.#delivery = this.#delivery.then(() => this.#callbacks.onUtterance(utterance)).catch((err) => log.catch(err));
  }
}

/** Moves an utterance's times by `offset` milliseconds. */
const shift = (utterance: Transcript.Utterance, offset: number): Transcript.Utterance => ({
  ...utterance,
  start: Math.round(utterance.start + offset),
  ...(utterance.end !== undefined && { end: Math.round(utterance.end + offset) }),
  ...(utterance.words && {
    words: utterance.words.map((word) => ({
      ...word,
      start: Math.round(word.start + offset),
      end: Math.round(word.end + offset),
    })),
  }),
});
