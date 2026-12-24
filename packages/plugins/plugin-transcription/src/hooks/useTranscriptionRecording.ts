//
// Copyright 2024 DXOS.org
//

import * as Effect from 'effect/Effect';
import { useCallback, useRef, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { Database, Feed, Obj } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { useIdentity } from '@dxos/halo-react';
import { log } from '@dxos/log';
import { useLiveTranscription } from '@dxos/react-ui-transcription';
import { type ContentBlock, Message, type Transcript } from '@dxos/types';

import { TranscriptionCapabilities, TranscriptOperation } from '#types';

export type TranscriptionRecording = {
  /** Whether transcription can be used: there is an EDGE and an identity to reach it with. */
  available: boolean;
  recording: boolean;
  /** What is being said and not final yet. */
  partial: string;
  toggleRecording: () => void;
};

/**
 * Drives the recording lifecycle for a transcript: opens an audio track, feeds it through the
 * transcriber, and appends what is said to the transcript's feed. Returns the
 * recording flag, the text not final yet, and a toggle callback for the caller to wire to UI.
 */
export const useTranscriptionRecording = (transcript: Transcript.Transcript): TranscriptionRecording => {
  const db = Obj.getDatabase(transcript);
  const identity = useIdentity();
  const feed = transcript.feed.target;

  const [recording, setRecording] = useState(false);
  const { invokePromise } = Hooks.useOperationInvoker();
  const settings = Hooks.useAtomCapability(TranscriptionCapabilities.Settings);
  const trackTranscriber = Hooks.useOptionalAtomCapability(TranscriptionCapabilities.TrackTranscriber);
  const [partial, setPartial] = useState('');

  // Append a transcribed message batch to the transcript's feed, enriching it first (when entity
  // extraction is enabled) with references to known entities mentioned in the transcript.
  const append = useCallback(
    async (block: ContentBlock.Transcript) => {
      if (!db || !feed) {
        return;
      }
      const sender = identity ? { identityDid: identity.did, name: identity.displayName } : {};
      let message = Obj.make(Message.Message, {
        sender,
        created: new Date().toISOString(),
        blocks: [block],
      });

      // `spaceId` provides the space context required by the process-affinity AiService/Database.
      // Fall back to the raw message if extraction fails (e.g. AI service unavailable).
      if (settings?.entityExtraction ?? true) {
        const { data, error } = await invokePromise(
          TranscriptOperation.EnrichMessage,
          { message },
          { spaceId: db.spaceId },
        );
        if (error) {
          log.warn('entity extraction failed; using raw transcript', { error });
        } else if (data?.message) {
          message = data.message;
        }
      }

      await Feed.append(feed, [message]).pipe(Effect.provide(Database.layer(db)), EffectEx.runAndForwardErrors);
    },
    [db, feed, identity, invokePromise, settings],
  );

  // Written in order, but not waited for: enrichment would otherwise hold back the partials after it.
  const written = useRef(Promise.resolve());
  const handleUtterance = useCallback(
    ({ final, text, start }: Transcript.Utterance, startedAt: number) => {
      setPartial(final ? '' : text);
      if (final && text.trim().length > 0) {
        const started = new Date(startedAt + start).toISOString();
        written.current = written.current
          .then(() => append({ _tag: 'transcript', started, text }))
          .catch((err) => log.catch(err));
      }
    },
    [append],
  );

  useLiveTranscription({
    active: recording,
    transcriber: trackTranscriber,
    onUtterance: handleUtterance,
    onStopped: () => setRecording(false),
    onDrained: async () => setPartial(''),
  });

  const toggleRecording = useCallback(() => setRecording((value) => !value), []);

  return { available: !!trackTranscriber, recording, partial, toggleRecording };
};
