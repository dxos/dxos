//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as Credential from '@dxos/compute/Credential';
import * as Service from '@dxos/compute/Service';
import { DXN } from '@dxos/keys';

import { GitHubCapabilities } from '#types';

import { fixtureLinkSource } from './fixtures.ts';

/** Replaces the plugin's default fetch: a story answers every link from fixtures, deterministic per URL. */
export const FixtureLinkSourcePlugin = Plugin.define(
  Plugin.makeMeta({ key: DXN.make('org.dxos.plugin.github.testing.linkSource'), name: 'Fixture link source' }),
).pipe(
  Plugin.addModule({
    id: 'linkSource',
    provides: [GitHubCapabilities.LinkSource],
    activate: () => Effect.succeed([Capability.contribute(GitHubCapabilities.LinkSource, fixtureLinkSource)]),
  }),
  Plugin.make,
);

/** Supplies the credentials service GitHub operations declare, for a story whose fixture handlers never read it. */
export const FixtureCredentialsPlugin = Plugin.define(
  Plugin.makeMeta({ key: DXN.make('org.dxos.plugin.github.testing.credentials'), name: 'Fixture credentials' }),
).pipe(
  Plugin.addModule({
    id: 'credentials',
    // The operation invoker takes the service providers once, as the app starts.
    activatesOn: ActivationEvents.Startup,
    provides: [Capabilities.ServiceProvider],
    activate: () =>
      Effect.succeed([
        Capability.contribute(
          Capabilities.ServiceProvider,
          Service.provide(Credential.CredentialsService, {
            lifecycle: 'application',
            make: () =>
              Layer.succeed(Credential.CredentialsService, {
                queryCredentials: async () => [],
                getCredential: async () => {
                  throw new Error('The story has no credentials.');
                },
              }),
          }),
        ),
      ]),
  }),
  Plugin.make,
);
