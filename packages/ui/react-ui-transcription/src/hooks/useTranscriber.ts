//
// Copyright 2025 DXOS.org
//

import { useEffect, useMemo, useRef } from 'react';

import { type Transcriber, type TranscriberCallbacks } from '@dxos/pipeline-transcription';

import { type TrackTranscriber } from '../capture/index.ts';

export type UseTranscriberOptions = Partial<Pick<TranscriberCallbacks, 'onUtterance' | 'onEnded'>> & {
  audioStreamTrack?: MediaStreamTrack;
  /** How the track is transcribed; undefined while transcription is unavailable. */
  transcriber?: TrackTranscriber;
};

/**
 * Transcribes a track live while started. Returns `undefined` until a track, a `transcriber` and an `onUtterance`
 * handler are supplied; opening it is the caller's job.
 */
export const useTranscriber = ({
  audioStreamTrack,
  transcriber: trackTranscriber,
  onUtterance,
  onEnded,
}: UseTranscriberOptions): Transcriber | undefined => {
  // Read through a ref, so a new `onEnded` closure does not rebuild (and so restart) the transcriber.
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;
  const transcriber = useMemo<Transcriber | undefined>(() => {
    if (!audioStreamTrack || !trackTranscriber || !onUtterance) {
      return undefined;
    }

    return trackTranscriber(audioStreamTrack)({ onUtterance, onEnded: (reason) => onEndedRef.current?.(reason) });
  }, [audioStreamTrack, trackTranscriber, onUtterance]);

  useEffect(() => {
    return () => {
      void transcriber?.close();
    };
  }, [transcriber]);

  return transcriber;
};
