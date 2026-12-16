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

import { Preferences } from '../contracts/index.ts';

const meta = Plugin.makeMeta({
  key: DXN.make('org.dxos.stories.services.plugin.preferencesMemory'),
  name: 'Preferences (memory)',
});

/** The id of this provider, which names itself because it is a second implementation of the tag. */
export const PROVIDER_ID = `${Preferences.Tag.key}/memory`;

/**
 * A provider of the rich service with no contract behind it: it requires nothing, so its consumers
 * make no RPC and nothing it holds is kept anywhere else.
 */
const provider = Service.provide(Preferences.Tag, {
  id: PROVIDER_ID,
  lifecycle: 'application',
  make: () =>
    Layer.sync(Preferences.Tag, () => {
      let theme: string = Preferences.DEFAULT_THEME;
      return Preferences.Tag.of({
        theme: Effect.sync(() => theme),
        setTheme: (next) => Effect.sync(() => void (theme = next)),
        fetches: Effect.succeed(0),
      });
    }),
});

/** Provides `Preferences` from this host's memory alone. */
const PreferencesMemoryPlugin = Plugin.define(meta).pipe(
  Plugin.addModule({
    id: 'provider',
    provides: [Capabilities.ServiceProvider],
    activatesOn: ActivationEvents.Startup,
    activate: () => Effect.succeed([Capability.contribute(Capabilities.ServiceProvider, provider)]),
  }),
  Plugin.make,
);

export default PreferencesMemoryPlugin;
