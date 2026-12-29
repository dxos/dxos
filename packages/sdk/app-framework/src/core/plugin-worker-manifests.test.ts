//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import { DXN } from '@dxos/keys';

import * as ActivationEvent from './activation-event.ts';
import * as PluginManifest from './plugin-manifest.ts';
import * as Plugin from './plugin.ts';

const manifest = (key: string): Plugin.Manifest => ({
  plugin: { key, name: key },
  modules: [
    {
      id: 'Services',
      url: `https://example.com/${key}.mjs`,
      activatesOn: ActivationEvent.Startup,
      requires: [{ identifier: 'org.dxos.test.host', arity: 'single' }],
      provides: [],
    },
  ],
});

const lazyPlugin = (
  key: string,
  { tags, dependsOn, worker = false }: { tags?: string[]; dependsOn?: string[]; worker?: boolean } = {},
): Plugin.Plugin =>
  Plugin.lazy(
    Plugin.makeMeta({ key: DXN.make(key), name: key, tags, dependsOn }),
    (): Promise<{ default: Plugin.PluginFactory }> => Promise.reject(new Error('not loaded')),
    worker ? { workerManifest: manifest(key) } : {},
  )();

describe('worker manifests', () => {
  test('a lazy stub carries the manifest its build recorded', ({ expect }) => {
    expect(Plugin.getWorkerManifest(lazyPlugin('org.dxos.test.a', { worker: true }))).toEqual(
      manifest('org.dxos.test.a'),
    );
    expect(Plugin.getWorkerManifest(lazyPlugin('org.dxos.test.b'))).toBeUndefined();
  });

  test('startup manifests cover core, enabled and their dependencies only', ({ expect }) => {
    const plugins = [
      lazyPlugin('org.dxos.test.core', { tags: ['system'], worker: true }),
      lazyPlugin('org.dxos.test.enabled', { dependsOn: ['org.dxos.test.dep'] }),
      lazyPlugin('org.dxos.test.dep', { worker: true }),
      lazyPlugin('org.dxos.test.disabled', { worker: true }),
    ];
    const manifests = Plugin.getStartupWorkerManifests(plugins, ['org.dxos.test.enabled']);
    expect(manifests.map(({ plugin }) => plugin.key).sort()).toEqual(['org.dxos.test.core', 'org.dxos.test.dep']);
  });

  test('a manifest survives being passed as JSON', ({ expect }) => {
    const definition = manifest('org.dxos.test.a');
    const parsed = Effect.runSync(PluginManifest.parseDefinition(PluginManifest.serializeDefinition(definition)));
    expect(parsed).toEqual(definition);
  });

  test('a value that is not a manifest is refused', ({ expect }) => {
    const error = Effect.runSync(PluginManifest.parseDefinition({ plugin: {} }).pipe(Effect.flip));
    expect(error).toBeInstanceOf(PluginManifest.PluginManifestError);
  });
});
