//
// Copyright 2026 DXOS.org
//

import { type ContentBlock } from '@dxos/types';

import { type LivePipeline, type RunOptions, runLivePipeline } from '../runtime/index.ts';
import { SentenceBuffer } from './sentence-buffer.ts';
import { type CreateTranscriber, type Transcriber } from './transcriber.ts';

export type AsrPipelineOptions = Omit<RunOptions, 'source'> & {
  /** The speech-to-text session: a microphone's in the browser, a scripted one offline. */
  createTranscriber: CreateTranscriber;
  /**
   * Re-segment the ASR output into complete sentences before it enters the pipeline, merging
   * fragments that the transcriber cut mid-sentence. @default false
   */
  segmentSentences?: boolean;
  /** Optional raw-segment hook invoked before each block enters the pipeline (e.g. live display). */
  onSegment?: (block: ContentBlock.Transcript) => void;
  /**
   * Text heard but not yet emitted as a segment, for live display: an utterance still being spoken, after any
   * unfinished sentence held back by {@link segmentSentences}. Empty once all of it has been emitted.
   */
  onPartial?: (text: string) => void;
  /** Whether audio reaches the model. */
  onConnectedChange?: (connected: boolean) => void;
  /** Silence (ms) reported on `end` so on-silence stages fire over the final window. */
  drainSilenceMs?: number;
};

/** Imperative handle to a running ASR → pipeline session. */
export type AsrPipeline = {
  /** Open the transcriber. */
  open: () => Promise<void>;
  /** Begin sending audio for transcription. */
  start: () => void;
  /** Stop sending audio (segments still pending are delivered by `end`). */
  stop: () => void;
  /** Stop waiting for pending segments. */
  abort: () => void;
  /** Deliver pending segments, signal silence, and drain the pipeline. */
  end: () => Promise<void>;
};

/**
 * The single end-to-end wiring: an ASR source ({@link Transcriber}) feeding the live orchestration
 * engine ({@link runLivePipeline}). Every consumer (editor driver, message-list recording, stories)
 * differs only by transcriber, stages, and commit sink — this is the one place audio → text → stages →
 * sink is assembled.
 */
export const runAsrPipeline = ({
  createTranscriber,
  segmentSentences = false,
  onSegment,
  onPartial,
  onConnectedChange,
  drainSilenceMs = 5_000,
  ...runOptions
}: AsrPipelineOptions): AsrPipeline => {
  const live: LivePipeline = runLivePipeline(runOptions);
  // Optionally merge mid-sentence ASR fragments into complete sentences before the pipeline sees them.
  const sentences = segmentSentences ? new SentenceBuffer() : undefined;
  const emit = (block: ContentBlock.Transcript) => {
    onSegment?.(block);
    live.block(block);
  };
  const handle = (block: ContentBlock.Transcript) => {
    for (const sentence of sentences?.push(block) ?? [block]) {
      emit(sentence);
    }
  };
  const transcriber: Transcriber = createTranscriber({
    onUtterance: ({ final, text, start }) => {
      if (final) {
        const started = new Date((transcriber.startedAt ?? 0) + start).toISOString();
        handle({ _tag: 'transcript', started, text });
        onPartial?.(sentences?.pending ?? '');
      } else {
        onPartial?.([sentences?.pending, text].filter(Boolean).join(' '));
      }
    },
    onConnectedChange,
  });
  let opening: Promise<unknown> = Promise.resolve();

  return {
    open: async () => {
      opening = transcriber.open();
      await opening;
    },
    start: () => transcriber.start(),
    stop: () => transcriber.stop(),
    abort: () => transcriber.abort(),
    end: async () => {
      // Audio heard while connecting can be flushed only once connected.
      await opening.catch(() => {});
      await transcriber.flush();
      // Emit any sentence still buffered after the final flush.
      if (sentences) {
        for (const sentence of sentences.flush()) {
          emit(sentence);
        }
      }
      onPartial?.('');
      live.silence(drainSilenceMs);
      await live.end();
      await transcriber.close();
    },
  };
};
