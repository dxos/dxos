//
// Copyright 2024 DXOS.org
//

import { useAtomValue } from '@effect/atom-react';
import { useCallback } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { Obj } from '@dxos/echo';
import { log } from '@dxos/log';
import { type Transcript } from '@dxos/types';

import { TranscriptionCapabilities } from '#types';

export type TranscriptionRecording = {
  recording: boolean;
  toggleRecording: () => void;
};

/**
 * The recording state of a transcript and a toggle for it. The recording itself is owned app-wide by
 * {@link TranscriptionCapabilities.TranscriptRecorder}, so it survives this view unmounting.
 */
export const useTranscriptionRecording = (transcript: Transcript.Transcript): TranscriptionRecording => {
  const recorder = Hooks.useCapability(TranscriptionCapabilities.TranscriptRecorder);
  const key = Obj.getURI(transcript);
  const recording = useAtomValue(recorder.recordingAtom(key));
  const toggleRecording = useCallback(
    () => void recorder.toggle(key, transcript).catch((err) => log.catch(err)),
    [recorder, key, transcript],
  );

  return { recording, toggleRecording };
};
