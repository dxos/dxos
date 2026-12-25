//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';

import { Model, TranscriptionService } from '@dxos/ai';
import * as Capability from '@dxos/app-framework/Capability';
import { Identity } from '@dxos/halo';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as EdgeAiClient from '@dxos/plugin-client/EdgeAiClient';
import { type TrackTranscriber, createDirectTranscriber } from '@dxos/react-ui-transcription/capture';

import { TranscriptionCapabilities } from '#types';

import { edgeTranscriptionLayer } from '../util/index.ts';

/** Transcribes a track straight through a speech model, once there is an EDGE and an identity to reach it with. */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const manager = yield* Capability.Service;
    const edgeClient = EdgeAiClient.make(manager);
    yield* Effect.addFinalizer(() => Effect.sync(() => edgeClient.dispose()));

    const model = TranscriptionService.model(Model.defaultTranscriptionModels.live.id).pipe(
      Layer.provide(edgeTranscriptionLayer(edgeClient)),
    );
    const transcriber: TrackTranscriber = (audioStreamTrack) => createDirectTranscriber({ audioStreamTrack, model });

    // Read through atoms, since the client and the identity arrive after this module.
    const available = Atom.make((get): TrackTranscriber | undefined => {
      const [client] = get(manager.atom(ClientCapabilities.Client));
      const [identity] = get(manager.atom(ClientCapabilities.IdentityService));
      return client &&
        identity &&
        EdgeAiClient.url(client.config.values.runtime?.services) &&
        Option.isSome(get(Identity.atom(identity)))
        ? transcriber
        : undefined;
    });
    return Capability.contribute(TranscriptionCapabilities.TrackTranscriber, available);
  }),
);
