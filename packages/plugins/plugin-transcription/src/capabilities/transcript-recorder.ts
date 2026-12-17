//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import { CallsServiceClient } from '@dxos/client/calls';
import { EdgeServiceName, getEdgeServiceEndpoint } from '@dxos/config';
import { Context } from '@dxos/context';
import { Database, Feed, Obj } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';
import { TranscriptionNotConfiguredError } from '@dxos/pipeline-transcription';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { createTranscriber } from '@dxos/react-ui-transcription/capture';
import { Message, type Transcript } from '@dxos/types';

import { TranscriptionCapabilities, TranscriptOperation } from '#types';

import { TranscriptRecorder } from '../transcript-recorder.ts';

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const registry = yield* Capability.get(Capabilities.AtomRegistry);
    // Resolved per recording: the client and settings may arrive after this module activates.
    const capabilities = yield* Capability.Service;
    const getSettings = () => {
      const [settingsAtom] = capabilities.getAll(TranscriptionCapabilities.Settings);
      return settingsAtom ? registry.get(settingsAtom) : undefined;
    };

    const recorder = new TranscriptRecorder<Transcript.Transcript>({
      acquireTrack: async () => {
        // Checked before `getUserMedia` so an unconfigured app never prompts for, or opens, the microphone.
        if (!getEdgeServiceEndpoint(capabilities.get(ClientCapabilities.Client).config, EdgeServiceName.Calls)) {
          throw new TranscriptionNotConfiguredError();
        }
        const deviceId = getSettings()?.audioDeviceId;
        // `ideal` (not `exact`) so an unavailable device falls back to the default rather than failing.
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: deviceId ? { deviceId: { ideal: deviceId } } : true,
        });
        const [track] = stream.getAudioTracks();
        invariant(track, 'no microphone track');
        return track;
      },
      createTranscriber: (audioStreamTrack, callbacks) => {
        const client = capabilities.get(ClientCapabilities.Client);
        const join = () => {
          const identityDid = client.halo.identity.get()?.did;
          invariant(identityDid, 'Transcription needs an identity.');
          return new CallsServiceClient(client.edge.http).joinTranscription(Context.default(), identityDid);
        };
        return createTranscriber({ audioStreamTrack, join, ...callbacks });
      },
      isAvailable: (transcript) => Obj.getDatabase(transcript) !== undefined && !Obj.isDeleted(transcript),
      write: async (transcript, blocks) => {
        const db = Obj.getDatabase(transcript);
        if (!db || blocks.length === 0) {
          return;
        }
        const feed = await transcript.feed.load();
        const identity = capabilities.get(ClientCapabilities.Client).halo.identity.get();
        let message = Obj.make(Message.Message, {
          sender: identity ? { identityDid: identity.did, name: identity.profile?.displayName } : {},
          created: new Date().toISOString(),
          blocks,
        });
        // Falls back to the raw message when extraction fails (e.g. AI service unavailable).
        if (getSettings()?.entityExtraction ?? true) {
          const { invokePromise } = capabilities.get(Capabilities.OperationInvoker);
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
    });

    yield* Effect.addFinalizer(() => Effect.promise(() => recorder.close()));
    return Capability.contribute(TranscriptionCapabilities.TranscriptRecorder, {
      recordingAtom: (key) => recorder.recordingAtom(key),
      toggle: (key, transcript) => recorder.toggle(key, transcript),
    });
  }),
);
