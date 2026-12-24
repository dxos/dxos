//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import type * as Atom from 'effect/reactivity/Atom';

import * as Capability from '@dxos/app-framework/Capability';
import { type EntityLookup as EntityLookupFn } from '@dxos/pipeline-transcription';
import { type TrackTranscriber as TrackTranscriber$ } from '@dxos/react-ui-transcription/capture';
import { type Transcript } from '@dxos/types';

import { TranscriptionNamespace } from '../namespace.ts';
import * as SettingsModule from './Settings.ts';

/**
 * Service contract for the meeting transcription manager. Consumers (e.g. plugin-meeting) depend on
 * this interface via the {@link TranscriptionManagerProvider} capability, not on the concrete
 * implementation, keeping the manager's browser/SDK dependencies out of consumer packages.
 */
export interface TranscriptionManager {
  readonly enabled: Atom.Atom<boolean>;
  /** What is said is appended to this transcript, which must be in a database. */
  setTranscript(transcript: Transcript.Transcript): void;
  setAudioTrack(track?: MediaStreamTrack): Promise<void>;
  setRecording(recording?: boolean): void;
  setEnabled(enabled: boolean): Promise<void>;
  /** Transcribes whatever audio is still buffered, resolving once it is written. */
  flush(): Promise<void>;
  open(): Promise<this>;
  close(): Promise<this>;
}

export type TranscriptionManagerProviderProps = {
  /** Who is heard on the audio track; defaults to the local identity. */
  speaker?: Transcript.Speaker;
};

export type TranscriptionManagerProvider = (props: TranscriptionManagerProviderProps) => TranscriptionManager;

export const TranscriptionManagerProvider = Capability.makeSingleton<TranscriptionManagerProvider>()(
  `${TranscriptionNamespace.key}.capability.transcriptionManager`,
);

/**
 * Transcribes a microphone track for a component, outside meetings. Undefined while transcription is unavailable (no
 * EDGE or no identity), so a control can be disabled, and no microphone requested, before it is used.
 */
export const TrackTranscriber = Capability.makeSingleton<Atom.Atom<TrackTranscriber$ | undefined>>()(
  `${TranscriptionNamespace.key}.capability.trackTranscriber`,
);

export const Settings = Capability.makeSingleton<Atom.Writable<SettingsModule.Settings>>()(
  `${TranscriptionNamespace.key}.capability.settings`,
);

/**
 * The single active editor transcription session. `id` is the editor's attendable id (the key it
 * registered under in `MarkdownCapabilities.EditorViews`); `recording` gates audio capture. `null`
 * when no session is active.
 */
export type RecordingSession = { id: string; recording: boolean };

export const RecordingSession = Capability.makeSingleton<Atom.Writable<RecordingSession | null>>()(
  `${TranscriptionNamespace.key}.capability.recordingSession`,
);

/**
 * Resolves entity references for live-transcription enrichment. Backend-agnostic (full-text, vector,
 * a remote service, …) so the headless driver depends on the function, not the database.
 */
export type EntityLookup = EntityLookupFn;

export const EntityLookup = Capability.makeSingleton<EntityLookupFn>()(
  `${TranscriptionNamespace.key}.capability.entityLookup`,
);

/**
 * Live transcription lifecycle, published by the driver for observers (toolbar spinner, testbench):
 * `recording` (mic capturing) → `draining` (mic off, finishing the pipeline) → `idle`.
 */
export type PipelinePhase = 'idle' | 'recording' | 'draining';

export const PipelineStatus = Capability.makeSingleton<Atom.Writable<{ phase: PipelinePhase }>>()(
  `${TranscriptionNamespace.key}.capability.pipelineStatus`,
);
