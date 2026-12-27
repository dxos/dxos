//
// Copyright 2026 DXOS.org
//

import { useEffect, useMemo, useRef, useState } from 'react';

import { log } from '@dxos/log';
import {
  type AsrPipeline,
  type CommitFn,
  type EntityLookup,
  type Stage,
  runAsrPipeline,
} from '@dxos/pipeline-transcription';
import { type Transcript } from '@dxos/types';

import { type TrackTranscriber } from '../capture/index.ts';
import { type PipelinePhase } from '../types.ts';
import { useAudioTrack } from './useAudioTrack.ts';

// Silence reported on drain so on-silence stages (e.g. summarization) fire over the final window.
const DRAIN_SILENCE_MS = 5_000;

export type RecordingPipelineOptions = {
  /** The transcriber for the captured track; a session starts only once both are present. */
  transcriber?: TrackTranscriber;
  /** Re-segment ASR output into complete sentences before the pipeline (merges mid-sentence cuts). */
  segmentSentences?: boolean;
  /**
   * Raw capture flag — recording (mic) or playing (file). When it flips false the hook drains
   * (delivering the transcriber's pending segments) before returning to idle.
   */
  active: boolean;
  /** Use the microphone as the ASR source; the hook owns the track and keeps it alive through drain. */
  microphone?: boolean;
  /** Externally-supplied track (file source). Used only when `microphone` is false. */
  track?: MediaStreamTrack;
  /** Audio constraints for the microphone source. */
  audioConstraints?: MediaTrackConstraints;
  /** Ordered pipeline stages applied to captured utterances. */
  stages: readonly Stage<any, any>[];
  /** Commit sink for enriched stage output. */
  commit: CommitFn;
  /** Optional entity-reference resolver injected into stages. */
  lookup?: EntityLookup;
  /** Every final utterance, before the stages annotate it; see `AsrPipelineOptions.onFinal`. */
  onFinal?: (utterance: Transcript.Utterance, zero: number) => void;
  /** Text heard but not yet final; see `AsrPipelineOptions.onPartial`. */
  onPartial?: (text: string) => void;
  /** Whether audio reaches the model; see `TranscriberCallbacks.onConnectedChange`. */
  onConnectedChange?: (connected: boolean) => void;
};

export type RecordingPipeline = {
  /** Lifecycle phase (idle → recording → draining → idle). */
  phase: PipelinePhase;
};

/**
 * Single ASR-capture engine binding for React consumers: drives an {@link AsrPipeline}
 * ({@link runAsrPipeline}) off a capture flag, sourcing audio from the microphone (owned here) or an
 * external track. The editor driver, message-list recording, and stories all build on this — varying
 * only by source, stages, and commit sink.
 */
export const useRecordingPipeline = ({
  active,
  microphone,
  track: externalTrack,
  audioConstraints,
  stages,
  commit,
  lookup,
  onFinal,
  onPartial,
  onConnectedChange,
  transcriber,
  segmentSentences,
}: RecordingPipelineOptions): RecordingPipeline => {
  // Phase machine: hold 'recording' for the commit when `active` flips off, then 'draining' until the
  // transcriber flushes, then 'idle' — so the tail of speech and its enrichment are not lost.
  const [phase, setPhase] = useState<PipelinePhase>('idle');
  const inUse = phase !== 'idle';
  useEffect(() => {
    setPhase((current) => (active ? 'recording' : current === 'recording' ? 'draining' : current));
  }, [active]);

  // Keep the mic alive through the drain; external (file) tracks are owned by the caller.
  const micTrack = useAudioTrack(!!microphone && inUse, audioConstraints);
  const track = microphone ? micTrack : externalTrack;

  // A fresh transcriber per track, so a closed session is never reused.
  const createTranscriber = useMemo(
    () => (track && transcriber ? transcriber(track) : undefined),
    [track, transcriber],
  );

  const pipelineRef = useRef<AsrPipeline | null>(null);

  // Start a live ASR pipeline session when recording. Stages/commit/lookup are captured for the
  // lifetime of the session (a config change mid-recording would orphan the run).
  useEffect(() => {
    if (phase !== 'recording' || !createTranscriber) {
      return;
    }
    const asr = runAsrPipeline({
      createTranscriber,
      segmentSentences,
      stages,
      commit,
      lookup,
      onFinal,
      onPartial,
      onConnectedChange,
      drainSilenceMs: DRAIN_SILENCE_MS,
    });
    pipelineRef.current = asr;
    let cancelled = false;
    // Started without waiting for the connection, so what is said meanwhile is transcribed too.
    asr.start();
    void asr.open().catch((err) => {
      if (!cancelled) {
        log.catch(err);
        setPhase('idle');
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, createTranscriber]);

  // Drain on stop: deliver pending segments, signal silence, end the session.
  useEffect(() => {
    if (phase !== 'draining') {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        await pipelineRef.current?.end();
      } catch (err) {
        log.catch(err);
      } finally {
        pipelineRef.current = null;
        if (!cancelled) {
          setPhase((current) => (current === 'draining' ? 'idle' : current));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [phase]);

  return { phase };
};
