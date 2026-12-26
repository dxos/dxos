//
// Copyright 2025 DXOS.org
//

import { BaseError } from '@dxos/errors';
import { type Transcript } from '@dxos/types';

/**
 * A live speech-to-text session over one audio source.
 *
 * What it hears reaches the `onUtterance` callback it was built with, in the order it was spoken.
 */
export interface Transcriber {
  /** When the zero of its utterances' clock was, in epoch milliseconds; unset until audio is first heard. */
  readonly startedAt: number | undefined;
  /** Opens the session, rejecting when a session already started cannot connect; hears nothing until {@link start}. */
  open(): Promise<unknown>;
  /** Ends the session, dropping utterances still pending. */
  close(): Promise<unknown>;
  /** Starts hearing audio; called before {@link open} resolves, it should keep what it hears until connected. */
  start(): void;
  /** Hears nothing more; utterances for audio already heard still arrive. */
  stop(): void;
  /** Stops, and resolves once every utterance for audio already heard is delivered. */
  flush(): Promise<void>;
  /** Releases a pending {@link flush}, dropping the utterances it was waiting for. */
  abort(): void;
}

export type TranscriberCallbacks = {
  /** Receives partials and finals in spoken order; the next one waits for this one to settle. */
  onUtterance: (utterance: Transcript.Utterance) => Promise<void> | void;
  /** Called with true once audio reaches the model, and with false when it no longer does. */
  onConnectedChange?: (connected: boolean) => void;
  /**
   * Called once when the service ends the session for good (the meeting ended, or this participant was removed or
   * refused), after which the transcriber takes no more audio; a consumer stops its recording here.
   */
  onEnded?: (reason: string) => void;
};

/** Builds a {@link Transcriber} delivering to the given callbacks: the one seam a pipeline is wired through. */
export type CreateTranscriber = (callbacks: TranscriberCallbacks) => Transcriber;

/** Raised when no transcription service is configured, so a caller can tell it from a session that failed. */
export class TranscriptionNotConfiguredError extends BaseError.extend(
  'TranscriptionNotConfiguredError',
  'Live transcription is not configured (runtime.services.edge.url).',
) {}
