//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import type * as Atom from 'effect/reactivity/Atom';

import * as Capability from '@dxos/app-framework/Capability';
import { type Database, type Feed } from '@dxos/echo';
import { type EntityLookup as EntityLookupFn } from '@dxos/pipeline-transcription';
import { type Message, type Transcript } from '@dxos/types';

import { TranscriptionNamespace } from '../namespace.ts';
import * as SettingsModule from './Settings.ts';

/**
 * Enriches a transcript message before it is written to the feed (e.g. entity linking).
 */
export type TranscriptMessageEnricher = (message: Message.Message) => Promise<Message.Message>;

/**
 * Service contract for the meeting transcription manager. Consumers (e.g. plugin-meeting) depend on
 * this interface via the {@link TranscriptionManagerProvider} capability, not on the concrete
 * implementation, keeping the manager's browser/SDK dependencies out of consumer packages.
 */
export interface TranscriptionManager {
  readonly enabled: Atom.Atom<boolean>;
  setFeed(db: Database.Database, feed: Feed.Feed): void;
  setAudioTrack(track?: MediaStreamTrack): Promise<void>;
  setRecording(recording?: boolean): void;
  setEnabled(enabled: boolean): Promise<void>;
  /** Transcribes whatever audio is still buffered, resolving once its segments are written. */
  flush(): Promise<void>;
  open(): Promise<this>;
  close(): Promise<this>;
}

export type TranscriptionManagerProviderProps = {
  messageEnricher?: TranscriptMessageEnricher;
};

export type TranscriptionManagerProvider = (props: TranscriptionManagerProviderProps) => TranscriptionManager;

export const TranscriptionManagerProvider = Capability.makeSingleton<TranscriptionManagerProvider>()(
  `${TranscriptionNamespace.key}.capability.transcriptionManager`,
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
 * App-wide owner of live transcript recordings, keyed by the transcript's URI, so a view that remounts reads the
 * recording it started and can still stop it.
 */
export interface TranscriptRecorder {
  recordingAtom(key: string): Atom.Atom<boolean>;
  toggle(key: string, transcript: Transcript.Transcript): Promise<void>;
}

export const TranscriptRecorder = Capability.makeSingleton<TranscriptRecorder>()(
  `${TranscriptionNamespace.key}.capability.transcriptRecorder`,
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
