//
// Copyright 2026 DXOS.org
//

import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapability from '@dxos/app-toolkit/AppCapability';
import { trim } from '@dxos/util';

import { ComputeSamplesNamespace } from './src/namespace.ts';

const config: Plugin.PluginConfig = Plugin.config({
  plugin: {
    key: ComputeSamplesNamespace.key,
    name: 'Compute samples',
    author: 'DXOS',
    description: trim`
      Sample durable processes for developing the compute runtime: a Mandelbrot renderer that checkpoints its
      progress, and a scripted coding agent that streams a transcript.
      It is headless and contributes processes only, so EDGE hosts them for the compute stories.
    `,
    source: 'https://github.com/dxos/dxos/tree/main/packages/plugins/plugin-compute-samples',
    icon: { key: 'ph--flask--regular', hue: 'neutral' },
    spec: 'PLUGIN.mdl',
    tags: ['labs'],
  },
  modules: [
    AppCapability.durableOperation(
      () => import('./src/capabilities/durable-operation.ts', { with: { type: 'module-url' } }),
    ),
  ],
});

export const { meta, make } = config;

export default config;
