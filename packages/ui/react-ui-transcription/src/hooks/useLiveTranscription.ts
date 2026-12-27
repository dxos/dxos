//
// Copyright 2026 DXOS.org
//

import { useCallback, useEffect, useRef, useState } from 'react';

import { log } from '@dxos/log';
import { type Transcriber } from '@dxos/pipeline-transcription';
import { type Transcript } from '@dxos/types';

import { type TrackTranscriber } from '../capture/index.ts';
import { type PipelinePhase } from '../types.ts';
import { useAudioTrack } from './useAudioTrack.ts';
import { useTranscriber } from './useTranscriber.ts';

export type LiveTranscriptionOptions = {
  /** Whether the user is recording; when it turns false, the last words are still delivered. */
  active: boolean;
  /** How the microphone is transcribed; while undefined no microphone is requested. */
  transcriber?: TrackTranscriber;
  audioConstraints?: MediaTrackConstraints;
  /** Receives partials and finals; `startedAt` is when the zero of their clock was, in epoch milliseconds. */
  onUtterance: (utterance: Transcript.Utterance, startedAt: number) => void;
  /** The session could not start, or ended for good; `active` should turn false. */
  onStopped: () => void;
  /** Runs once the last words are delivered, before the session is torn down. */
  onDrained?: () => Promise<void>;
};

/** Transcribes the microphone while `active`, and keeps the session until its last words have arrived. */
export const useLiveTranscription = ({
  active,
  transcriber: trackTranscriber,
  audioConstraints,
  onUtterance,
  onStopped,
  onDrained,
}: LiveTranscriptionOptions): { phase: PipelinePhase } => {
  const [phase, setPhase] = useState<PipelinePhase>('idle');
  useEffect(() => {
    setPhase((current) => (active ? 'recording' : current === 'recording' ? 'draining' : current));
  }, [active]);

  // Read through refs, so a new closure does not rebuild (and so restart) the session.
  const callbacks = useRef({ onUtterance, onStopped, onDrained });
  callbacks.current = { onUtterance, onStopped, onDrained };
  const transcriberRef = useRef<Transcriber | undefined>(undefined);
  const handleUtterance = useCallback((utterance: Transcript.Utterance) => {
    callbacks.current.onUtterance(utterance, transcriberRef.current?.startedAt ?? Date.now());
  }, []);

  const track = useAudioTrack(phase !== 'idle' && !!trackTranscriber, audioConstraints);
  const transcriber = useTranscriber({
    audioStreamTrack: track,
    transcriber: trackTranscriber,
    onUtterance: handleUtterance,
    onEnded: () => callbacks.current.onStopped(),
  });

  transcriberRef.current = transcriber;

  useEffect(() => {
    if (!transcriber || phase === 'idle') {
      return;
    }
    let cancelled = false;
    if (phase === 'recording') {
      // Started without waiting for the connection, so what is said meanwhile is transcribed too.
      transcriber.start();
      void transcriber.open().catch((err) => {
        if (!cancelled) {
          log.catch(err);
          callbacks.current.onStopped();
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [transcriber, phase]);

  useEffect(() => {
    if (phase !== 'draining') {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        await transcriber?.flush();
        await callbacks.current.onDrained?.();
      } catch (err) {
        log.catch(err);
      } finally {
        if (!cancelled) {
          setPhase((current) => (current === 'draining' ? 'idle' : current));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [phase, transcriber]);

  return { phase };
};
