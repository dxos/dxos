//
// Copyright 2026 DXOS.org
//

import { build as esbuild } from 'esbuild';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rollup } from 'rollup';
import { build as vite } from 'vite';
import { afterEach, beforeEach, describe, test, vi } from 'vitest';

import { LogLevel, type LogProcessor, log } from '@dxos/log';

import { PUBLIC_ENV } from './env.ts';
import { ConfigPlugin as EsbuildPlugin } from './esbuild-plugin.ts';
import { ConfigPlugin as RollupPlugin } from './rollup-plugin.ts';
import { type ConfigPluginOpts } from './types.ts';
import { ConfigPlugin as VitePlugin } from './vite-plugin.ts';

const SECRET = 'dummy-secret-value';

const bundlers: Record<string, (root: string, options: ConfigPluginOpts) => Promise<unknown>> = {
  vite: (root, options) =>
    vite({
      root,
      configFile: false,
      logLevel: 'silent',
      plugins: [VitePlugin({ root, ...options })],
      build: { outDir: 'out', rollupOptions: { input: join(root, 'entry.js') } },
    }),
  rollup: async (root, options) => {
    const bundle = await rollup({ input: join(root, 'entry.js'), plugins: [RollupPlugin(options)] });
    await bundle.write({ dir: join(root, 'out') });
    await bundle.close();
  },
  esbuild: (root, options) =>
    esbuild({
      entryPoints: [join(root, 'entry.js')],
      outdir: join(root, 'out'),
      bundle: true,
      plugins: [EsbuildPlugin(options)],
    }),
};

describe('ConfigPlugin', () => {
  let root: string;
  let warnings: string[];
  let stopCollecting: () => void;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'config-plugin-'));
    await writeFile(join(root, 'dx.yml'), 'version: 1\n');
    await writeFile(join(root, 'dx-env.yml'), 'DX_MAPPED_URL:\n  path: runtime.services.edge.url\n  type: string\n');
    await writeFile(
      join(root, 'entry.js'),
      'globalThis.config = [__CONFIG_DEFAULTS__, __CONFIG_ENVS__, __CONFIG_LOCAL__, __DXOS_CONFIG__];\n',
    );
    warnings = [];
    const collect: LogProcessor = (_config, entry) => {
      if (entry.level === LogLevel.WARN) {
        warnings.push(JSON.stringify([entry.message, entry.computedContext]));
      }
    };
    stopCollecting = log.addProcessor(collect);
    vi.stubEnv('DX_FAKE_SERVICE_TOKEN', SECRET);
    vi.stubEnv('DX_ENVIRONMENT', 'environment-value');
    vi.stubEnv('DX_CUSTOM_FLAG', 'custom-value');
    vi.stubEnv('DX_MAPPED_URL', 'https://mapped.test/');
  });

  afterEach(async () => {
    stopCollecting();
    vi.unstubAllEnvs();
    await rm(root, { recursive: true });
  });

  for (const [name, build] of Object.entries(bundlers)) {
    test(`a ${name} bundle holds declared variables only, and the build names the others`, async ({ expect }) => {
      await build(root, {
        configPath: join(root, 'dx.yml'),
        envPath: join(root, 'dx-env.yml'),
        env: ['DX_CUSTOM_FLAG'],
      });

      const files = await readdir(join(root, 'out'), { recursive: true, withFileTypes: true });
      const output = (
        await Promise.all(
          files.filter((file) => file.isFile()).map((file) => readFile(join(file.parentPath, file.name), 'utf-8')),
        )
      ).join('\n');
      for (const embedded of ['environment-value', 'custom-value', 'https://mapped.test/']) {
        expect(output.includes(embedded), embedded).toBe(true);
      }
      // Compared as booleans, so a failure does not print the shell's real variables.
      expect(output.includes(SECRET)).toBe(false);
      expect(output.includes('DX_FAKE_SERVICE_TOKEN')).toBe(false);

      const warning = warnings.join('\n');
      expect(warning).toContain('DX_FAKE_SERVICE_TOKEN');
      expect(warning).not.toContain(SECRET);
      for (const declared of ['DX_ENVIRONMENT', 'DX_CUSTOM_FLAG', 'DX_MAPPED_URL']) {
        expect(warning).not.toContain(declared);
      }
    });
  }

  test('embeds no variable by default that is named as a secret', ({ expect }) => {
    const secretLike = PUBLIC_ENV.filter((name) => /SECRET|TOKEN|PASSWORD|PRIVATE|CREDENTIAL|HEADERS|KEY/.test(name));
    // Keys a browser sends with its own requests, so every visitor sees them anyway.
    expect(secretLike).toEqual(['DX_IPDATA_API_KEY', 'DX_POSTHOG_API_KEY']);
  });
});
