//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as Service from '@dxos/compute/Service';
import { DXN } from '@dxos/keys';

import { Summarizer } from '../contracts/index.ts';

const meta = Plugin.makeMeta({ key: DXN.make('org.dxos.stories.services.plugin.summarizer'), name: 'Summarizer' });

const provider = Service.provide(Summarizer.Contract, {
  // Built for each call and disposed when its stream ends, as an entrypoint on EDGE is.
  lifecycle: 'call',
  requires: [Summarizer.Gateway],
  make: () =>
    Layer.effect(
      Summarizer.Contract,
      Effect.gen(function* () {
        const gateway = yield* Summarizer.Gateway;
        const summarizer: Summarizer.Client = {
          summarize: ({ text }) => gateway.complete(`Summarize: ${text}`),
        };
        return summarizer;
      }),
    ),
});

/** Provides `Summarizer`, once a call, in a host that has an AI gateway. */
const SummarizerPlugin = Plugin.define(meta).pipe(
  Plugin.addModule({
    id: 'provider',
    provides: [Capabilities.ServiceProvider],
    activatesOn: ActivationEvents.Startup,
    activate: () => Effect.succeed([Capability.contribute(Capabilities.ServiceProvider, provider)]),
  }),
  Plugin.make,
);

export default SummarizerPlugin;
