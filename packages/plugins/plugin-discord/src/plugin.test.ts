//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as BrainPlugin from '@dxos/plugin-brain/BrainPlugin';
import * as ClientPlugin from '@dxos/plugin-client/ClientPlugin';
import * as ConnectorPlugin from '@dxos/plugin-connector/ConnectorPlugin';
import * as Harness from '@dxos/plugin-testing/Harness';
import * as ThreadPlugin from '@dxos/plugin-thread/ThreadPlugin';

import * as DiscordPlugin from '#meta';

import { DiscordNamespace } from './namespace.ts';

await Harness.preload({
  plugins: [
    ClientPlugin.make({}),
    ConnectorPlugin.make(),
    ThreadPlugin.make(),
    BrainPlugin.make(),
    DiscordPlugin.make(),
  ],
});

const moduleId = (name: string) => `${DiscordNamespace.key}.module.${name}`;

describe('DiscordPlugin', () => {
  test('modules activate on the expected events', async ({ expect }) => {
    await using harness = await Harness.createComposerTestApp({
      plugins: [
        ClientPlugin.make({}),
        ConnectorPlugin.make(),
        ThreadPlugin.make(),
        BrainPlugin.make(),
        DiscordPlugin.make(),
      ],
    });

    // Both modules are dependency-mode with no requires, so they activate in the
    // startup wave without waiting on any legacy ordering event.
    expect(harness.manager.getActive()).toEqual(
      expect.arrayContaining([
        moduleId('DiscordConnector'),
        moduleId('OperationHandler'),
        moduleId('DiscordChannelBackend'),
      ]),
    );
  }, 30_000);
});
