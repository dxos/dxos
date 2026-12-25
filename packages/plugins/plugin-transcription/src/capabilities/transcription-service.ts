//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { TranscriptionService } from '@dxos/ai';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Service from '@dxos/compute/Service';
import * as EdgeAiClient from '@dxos/plugin-client/EdgeAiClient';

import { edgeTranscriptionLayer } from '../util/index.ts';

/** Speech models for operations run in the app; on EDGE its own runtime provides them. */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const manager = yield* Capability.Service;
    const edgeClient = EdgeAiClient.make(manager);
    yield* Effect.addFinalizer(() => Effect.sync(() => edgeClient.dispose()));
    return Capability.contribute(
      Capabilities.ServiceProvider,
      Service.provide(TranscriptionService.TranscriptionService, {
        lifecycle: 'application',
        requires: [],
        make: () => edgeTranscriptionLayer(edgeClient),
      }),
    );
  }),
);
