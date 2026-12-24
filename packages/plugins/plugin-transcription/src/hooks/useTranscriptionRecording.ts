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
import { Transcript } from '@dxos/types';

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

  const append = useCallback(
    async (utterance: Transcript.Utterance, zero: number) => {
      if (!db || !feed) {
        return;
      }
      const speaker = identity && {
        id: identity.did,
        actor: { identityDid: identity.did, name: identity.displayName },
      };
      const write = (entries: Transcript.TranscriptEntry[]) =>
        Feed.append(feed, entries).pipe(Effect.provide(Database.layer(db)), EffectEx.runAndForwardErrors);
      await write([Transcript.makeUtteranceEntry(transcript, { ...utterance, speaker }, zero)]);

      if (settings?.entityExtraction ?? true) {
        // `spaceId` provides the space context required by the process-affinity Database.
        const { data, error } = await invokePromise(
          TranscriptOperation.AnnotateUtterance,
          { utterance: { id: utterance.id, text: utterance.text } },
          { spaceId: db.spaceId },
        );
        if (error) {
          log.warn('entity extraction failed; the names in this utterance are not linked', { error });
        } else if (data && data.annotations.length > 0) {
          await write(data.annotations.map(Transcript.makeEntry));
        }
      }
    },
    [db, feed, identity, invokePromise, settings, transcript],
  );

  // Written in order, but not waited for: annotating would otherwise hold back the partials after it.
  const written = useRef(Promise.resolve());
  const handleUtterance = useCallback(
    (utterance: Transcript.Utterance, startedAt: number) => {
      const { final, text } = utterance;
      setPartial(final ? '' : text);
      if (final && text.trim().length > 0) {
        written.current = written.current.then(() => append(utterance, startedAt)).catch((err) => log.catch(err));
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
