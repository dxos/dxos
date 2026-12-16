//
// Copyright 2025 DXOS.org
//

import { describe, test } from 'vitest';

import * as CallsPlugin from '@dxos/plugin-calls/CallsPlugin';
import * as ClientPlugin from '@dxos/plugin-client/ClientPlugin';
import * as MarkdownPlugin from '@dxos/plugin-markdown/MarkdownPlugin';
import * as Harness from '@dxos/plugin-testing/Harness';
import * as TranscriptionPlugin from '@dxos/plugin-transcription/TranscriptionPlugin';

import * as MeetingPlugin from '#meta';

import { MeetingNamespace } from './namespace.ts';

// Meetings declares these in `dependsOn`, and a plugin activates only with its dependencies present.
const plugins = () => [
  ClientPlugin.make({}),
  CallsPlugin.make(),
  TranscriptionPlugin.make(),
  MarkdownPlugin.make(),
  MeetingPlugin.make(),
];

await Harness.preload({ plugins: plugins() });

const moduleId = (name: string) => `${MeetingNamespace.key}.module.${name}`;

describe('MeetingPlugin', () => {
  test('modules activate on the expected events', async ({ expect }) => {
    await using harness = await Harness.createComposerTestApp({
      plugins: plugins(),
    });

    // AppGraphBuilder requires CallsCapabilities.Manager, which the headless (node) variant of
    // plugin-calls does not provide, so it does not activate in this harness. OperationHandler is a
    // dependency-mode root, so it activates immediately. ReactSurface is gated on roles.
    expect(harness.manager.getActive()).toEqual(
      expect.arrayContaining([moduleId('schema'), moduleId('OperationHandler')]),
    );
  });
});
