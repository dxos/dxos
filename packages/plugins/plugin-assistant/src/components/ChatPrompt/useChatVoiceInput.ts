//
// Copyright 2026 DXOS.org
//

import { type RefObject, useCallback, useEffect, useMemo, useRef } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as TranscriptionCapabilities from '@dxos/plugin-transcription/TranscriptionCapabilities';
import { type ChatEditorController } from '@dxos/react-ui-chat';
import { isNativeAudioInput, useLiveTranscription } from '@dxos/react-ui-transcription';
import * as UiHooks from '@dxos/react-ui/Hooks';
import { type Transcript } from '@dxos/types';
import { PendingTextStreamer, cancelPendingText, editorPendingTextSink, pendingTextState } from '@dxos/ui-editor';

import { AssistantNamespace } from '../../namespace.ts';

/**
 * Drives word-by-word streaming transcription into the chat editor via PendingTextStreamer.
 * Reads the active RecordingSession and Settings capabilities; activates when the session id
 * matches the given docId and the session is recording.
 */
export const useChatVoiceInput = (docId: string, editorRef: RefObject<ChatEditorController | null>): void => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  // Voice input is optional: tolerate the transcription plugin being absent (no session ⇒ inactive).
  const [session, setSession] = Hooks.useOptionalAtomCapabilityState(TranscriptionCapabilities.RecordingSession);
  const [settings] = Hooks.useOptionalAtomCapabilityState(TranscriptionCapabilities.Settings);
  const trackTranscriber = Hooks.useOptionalAtomCapability(TranscriptionCapabilities.TrackTranscriber);

  const active = !!session?.recording && session.id === docId;

  const streamerRef = useRef<PendingTextStreamer | null>(null);
  // Where the pending block will be opened, captured when recording begins: by the time the first
  // transcription lands the selection may have moved.
  const anchorRef = useRef<number | undefined>(undefined);
  const startedRef = useRef(false);

  const handleUtterance = useCallback(({ final, text: heard }: Transcript.Utterance) => {
    const text = heard.trim();
    if (text.length === 0) {
      return;
    }
    if (!startedRef.current) {
      startedRef.current = true;
      // No placeholder: the arriving text is the feedback.
      streamerRef.current?.start({ anchor: anchorRef.current });
    }
    if (final) {
      streamerRef.current?.push(text);
    } else {
      streamerRef.current?.pushInterim(text);
    }
  }, []);

  const audioConstraints = useMemo<MediaTrackConstraints | undefined>(
    () =>
      // A native selection is routed through the audio session, not through constraints: WebKit
      // rejects an id it did not issue, and the rejection stops capture entirely.
      settings?.audioDeviceId && !isNativeAudioInput(settings.audioDeviceId)
        ? { deviceId: { exact: settings.audioDeviceId } }
        : undefined,
    [settings?.audioDeviceId],
  );

  const { phase } = useLiveTranscription({
    active,
    transcriber: trackTranscriber,
    audioConstraints,
    onUtterance: handleUtterance,
    onStopped: () => setSession?.(() => null),
    onDrained: async () => streamerRef.current?.flush(),
  });
  const running = phase !== 'idle';

  // Create/destroy the streamer when a session starts and once it has drained.
  useEffect(() => {
    if (!running) {
      return;
    }
    const view = editorRef.current?.view;
    if (!view) {
      return;
    }

    const streamer = new PendingTextStreamer(editorPendingTextSink(view), {
      // Batch by default: a transcription arrives as a finished phrase, and revealing it word by word
      // lags the speaker by the length of what they just said.
      mode: settings?.streamMode ?? 'batch',
      wordIntervalMs: settings?.wordIntervalMs ?? 80,
    });
    // Deliberately not started here. `start` opens the pending-text block, which paints the
    // "Recording…" placeholder and its confirm/discard affordances the moment the mic is tapped —
    // occupying the prompt before there is anything to confirm. The block is opened lazily by the
    // first transcription instead (see `handleUtterance`), so tapping the mic changes nothing visible
    // and text simply appears when it arrives.
    anchorRef.current = view.state.selection.main.head;
    startedRef.current = false;
    streamerRef.current = streamer;

    return () => {
      streamer.dispose();
      streamerRef.current = null;
      startedRef.current = false;
      // Drop the placeholder if nothing was transcribed; otherwise leave it for review.
      const currentView = editorRef.current?.view;
      if (currentView) {
        const pending = currentView.state.field(pendingTextState, false);
        if (pending && pending.final.length === 0) {
          currentView.dispatch({ effects: cancelPendingText.of() });
        }
      }
    };
  }, [running, settings?.streamMode, settings?.wordIntervalMs]);
};
