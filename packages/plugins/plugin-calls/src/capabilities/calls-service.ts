//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import { RealtimeKitSession, RealtimeKitSessionImpl } from '@dxos/av';
import { CallsServiceClient } from '@dxos/client/calls';
import * as Service from '@dxos/compute/Service';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';

import { CallsCapabilities, CallsService, MediaService } from '#types';

import { MediaServiceImpl, makeLocalCallsService } from '../calls/index.ts';

/**
 * The device's one RealtimeKit session, its `MediaService` and its local `CallsService`, built once per app and
 * shared: as capabilities for the UI and as `application`-lifecycle providers for Effect code.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const client = yield* ClientCapabilities.Client;
    const registry = yield* Capabilities.AtomRegistry;
    const session = new RealtimeKitSessionImpl();
    const media = new MediaServiceImpl({ session, registry });
    yield* Effect.tryPromise(() => media.open());
    // Read per call: `client.edge` invariants while EDGE is unavailable, which must not fail the plugin's activation.
    const callsService = makeLocalCallsService({ client: () => new CallsServiceClient(client.edge.http), session });
    yield* Effect.addFinalizer(() =>
      Effect.promise(async () => {
        await media.close();
        await session.leave();
      }),
    );

    return [
      Capability.contribute(CallsCapabilities.Session, session),
      Capability.contribute(CallsCapabilities.MediaService, media),
      Capability.contribute(CallsCapabilities.CallsService, callsService),
      Capability.contribute(
        Capabilities.ServiceProvider,
        Service.provide(RealtimeKitSession, {
          lifecycle: 'application',
          make: () => Layer.succeed(RealtimeKitSession, session),
        }),
      ),
      Capability.contribute(
        Capabilities.ServiceProvider,
        Service.provide(MediaService.MediaService, {
          lifecycle: 'application',
          make: () => Layer.succeed(MediaService.MediaService, media),
        }),
      ),
      Capability.contribute(
        Capabilities.ServiceProvider,
        Service.provide(CallsService.CallsService, {
          lifecycle: 'application',
          make: () => Layer.succeed(CallsService.CallsService, callsService),
        }),
      ),
    ];
  }),
);
