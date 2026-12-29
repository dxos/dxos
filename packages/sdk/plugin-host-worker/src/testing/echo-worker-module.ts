//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as WorkerCapabilities from '@dxos/app-framework/WorkerCapabilities';
import * as WorkerEvents from '@dxos/app-framework/WorkerEvents';
import * as Service from '@dxos/compute/Service';
import { ConfigService } from '@dxos/config';
import * as Hook from '@dxos/effect/Hook';
import { RpcRouter } from '@dxos/rpc';

import { EchoRpcs } from './echo-rpcs.ts';

/** A worker module reached by URL: serves {@link EchoRpcs} and counts sessions off the hook bus. */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const host = yield* Capability.get(WorkerCapabilities.Host);
    let sessions = 0;
    yield* Hook.on(WorkerEvents.SessionOpened, () => Effect.sync(() => sessions++)).pipe(
      Effect.provideService(Hook.Controller, host.hooks),
    );

    const provider = Service.sideEffect('org.dxos.test.echo', {
      lifecycle: 'application',
      requires: [RpcRouter.RpcRouter, ConfigService],
      make: () =>
        Layer.effectDiscard(
          Effect.gen(function* () {
            const config = yield* ConfigService;
            yield* RpcRouter.serve('echo.', EchoRpcs).pipe(
              Effect.provide(
                EchoRpcs.toLayer({
                  'echo.echo': ({ text }) => Effect.succeed(`${config.get('runtime.app.org')}:${text}`),
                  'echo.sessions': () => Effect.sync(() => sessions),
                }),
              ),
            );
          }),
        ),
    });
    return Capability.contribute(Capabilities.ServiceProvider, provider);
  }),
);
