//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as AiError from 'effect/ai/AiError';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Stream from 'effect/Stream';

import { type Transcript } from '@dxos/types';

/** Rate of the audio {@link Service.stream} takes, in samples per second. */
export const SAMPLE_RATE = 16_000;

/** A chunk of 16-bit PCM, mono, at {@link SAMPLE_RATE}. */
export type PcmAudio = Int16Array<ArrayBuffer>;

/** A whole recording in its own format. */
export type AudioFile = {
  readonly data: Uint8Array<ArrayBuffer>;
  /** E.g. `audio/flac`. */
  readonly mediaType: string;
};

export type StreamOptions = {
  /** Runs once the model takes audio; `audio` is not read before then. */
  readonly onReady?: Effect.Effect<void>;
};

export interface Service {
  /**
   * Transcribes speech as it is spoken: partials, then the final text, of each utterance under one id. Times count
   * from the first sample. When `audio` ends, the stream ends after the last utterance is final.
   */
  readonly stream: <E = never, R = never>(
    audio: Stream.Stream<PcmAudio, E, R>,
    options?: StreamOptions,
  ) => Stream.Stream<Transcript.Utterance, AiError.AiError | E, R>;

  /** Transcribes a whole recording; every utterance is final and times count from its start. */
  readonly transcribe: (file: AudioFile) => Effect.Effect<readonly Transcript.Utterance[], AiError.AiError>;
}

/** One speech-to-text model, already resolved; get one from `TranscriptionService.model`. */
export class TranscriptionModel extends Context.Service<TranscriptionModel, Service>()('@dxos/ai/TranscriptionModel') {}

/** {@link Service.stream} of the model in context. */
export const stream = <E = never, R = never>(
  audio: Stream.Stream<PcmAudio, E, R>,
  options?: StreamOptions,
): Stream.Stream<Transcript.Utterance, AiError.AiError | E, R | TranscriptionModel> =>
  Stream.unwrap(Effect.map(TranscriptionModel, (model) => model.stream(audio, options)));

/** {@link Service.transcribe} of the model in context. */
export const transcribe = (
  file: AudioFile,
): Effect.Effect<readonly Transcript.Utterance[], AiError.AiError, TranscriptionModel> =>
  Effect.flatMap(TranscriptionModel, (model) => model.transcribe(file));
