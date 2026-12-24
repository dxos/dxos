//
// Copyright 2026 DXOS.org
//

// A UI-free entrypoint (`@dxos/react-ui-transcription/capture`): the transcriber construction with no
// React attached, so capability modules can build a pipeline without pulling the components in.

import { type CreateTranscriber } from '@dxos/pipeline-transcription';

export * from './audio-inputs.ts';
export * from './direct-transcriber.ts';
export * from './microphone-bridge.ts';
export * from './pcm-capture.ts';
export * from './realtime-kit-transcriber.ts';

/** Builds the transcriber for a session's audio track, e.g. with `createDirectTranscriber`. */
export type TrackTranscriber = (track: MediaStreamTrack) => CreateTranscriber;
