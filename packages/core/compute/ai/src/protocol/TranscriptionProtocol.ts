//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { Transcript } from '@dxos/types';

import * as AiProtocol from './AiProtocol.ts';

/**
 * The transcription routes (spec `org.dxos.compute.transcription`), the same for every speech model. A `GET` upgrade
 * is live speech: binary messages are 16-bit little-endian PCM at 16 kHz, mono, and text messages are
 * {@link ClientMessage}. A `POST` is a whole recording.
 */
export const TRANSCRIBE_PATH = `${AiProtocol.PATH_PREFIX}/transcribe`;

/** Query parameter naming the model, a catalog id. */
export const MODEL_PARAM = 'model';

/** Samples in each live audio message: 80 ms, the size Deepgram recommends for Flux. */
export const FRAME_SAMPLES = 1_280;

/** Named so the inferred types below need no reference into `@dxos/types` internals. */
const Utterance: Schema.Codec<Transcript.Utterance, typeof Transcript.Utterance.Encoded> = Transcript.Utterance;

/** No more audio; the server answers with what is left, then `finished`. */
export const FinishMessage = Schema.Struct({ type: Schema.Literal('finish') });

export const ClientMessage = FinishMessage;
export type ClientMessage = typeof ClientMessage.Type;

export const ServerMessage = Schema.Union([
  /** Audio now reaches the model. */
  Schema.Struct({ type: Schema.Literal('ready') }),
  Schema.Struct({ type: Schema.Literal('utterance'), utterance: Utterance }),
  /** Answers `finish`; the server then closes. */
  Schema.Struct({ type: Schema.Literal('finished') }),
  /** The server then closes. */
  Schema.Struct({ type: Schema.Literal('error'), error: AiProtocol.ErrorBody }),
]);
export type ServerMessage = typeof ServerMessage.Type;

export const TranscribeResponse = Schema.Struct({ utterances: Schema.Array(Utterance) });
export type TranscribeResponse = typeof TranscribeResponse.Type;
