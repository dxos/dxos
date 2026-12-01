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

import { Preferences, Settings } from '../contracts/index.ts';

const meta = Plugin.makeMeta({ key: DXN.make('org.dxos.stories.services.plugin.preferences'), name: 'Preferences' });

/**
 * The client-side provider of the rich service. It builds `Preferences` from the `Settings`
 * contract, which the host binds in memory or over a port, and keeps what it read in its own state.
 */
const provider = Service.provide(Preferences.Tag, {
  lifecycle: 'application',
  requires: [Settings.Contract],
  make: () =>
    Layer.effect(
      Preferences.Tag,
      Effect.gen(function* () {
        const settings = yield* Settings.Contract;
        let cached: string | undefined;
        let fetches = 0;
        return Preferences.Tag.of({
          theme: Effect.suspend(() => {
            if (cached !== undefined) {
              return Effect.succeed(cached);
            }
            fetches += 1;
            return settings.get({ key: Preferences.THEME_KEY }).pipe(
              Effect.map((value) => value ?? Preferences.DEFAULT_THEME),
              Effect.tap((value) => Effect.sync(() => (cached = value))),
            );
          }),
          setTheme: (theme) =>
            settings.set({ key: Preferences.THEME_KEY, value: theme }).pipe(
              Effect.tap(() => Effect.sync(() => (cached = theme))),
              Effect.asVoid,
            ),
          fetches: Effect.sync(() => fetches),
        });
      }),
    ),
});

/** Provides `Preferences` over the `Settings` contract, wherever that contract is provided. */
const PreferencesPlugin = Plugin.define(meta).pipe(
  Plugin.addModule({
    id: 'provider',
    provides: [Capabilities.ServiceProvider],
    activatesOn: ActivationEvents.Startup,
    activate: () => Effect.succeed([Capability.contribute(Capabilities.ServiceProvider, provider)]),
  }),
  Plugin.make,
);

export default PreferencesPlugin;
