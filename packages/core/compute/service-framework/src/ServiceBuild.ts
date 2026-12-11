//
// Copyright 2026 DXOS.org
//

import * as esbuild from 'esbuild';
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import * as Service from './Service.ts';
import * as ServiceManifest from './ServiceManifest.ts';

/** The names a service's config may have. */
export const CONFIG_FILES = ['dx.config.ts', 'dx.config.mjs', 'dx.config.js'];

/** Where a build writes its modules and manifest, relative to the project. */
export const OUT_DIR = 'dist/service';

/** One file of a build, by its path relative to the output directory. */
export type File = { readonly path: string; readonly content: Uint8Array };

export type Build = {
  readonly dir: string;
  readonly config: Service.ServiceConfig;
  readonly manifest: ServiceManifest.Manifest;
  /** The modules and `manifest.json`; only the manifest for an external service. */
  readonly files: readonly File[];
};

/** Why a service could not be read or built. */
export class BuildError extends Error {
  override readonly name = 'ServiceBuildError';
}

/**
 * The resolution a bundle takes: the workerd builds of dependencies, and the TypeScript sources of workspace packages,
 * which may not be built.
 */
const CONDITIONS = ['source', 'workerd', 'worker', 'browser', 'import', 'module', 'default'];

/** The path of the project's `dx.config.*`, if it has one. */
export const findConfig = (dir: string): string | undefined =>
  CONFIG_FILES.map((name) => join(dir, name)).find((path) => existsSync(path));

/**
 * Reads a project's `dx.config.ts`. The config holds contracts, whose schemas are code, so it is bundled and imported
 * rather than serialized; a plugin's config is data only.
 */
export const loadConfig = async (dir: string): Promise<Service.ServiceConfig> => {
  const path = findConfig(dir);
  if (!path) {
    throw new BuildError(`No dx.config.ts in ${dir}.`);
  }
  const scratch = await mkdtemp(join(tmpdir(), 'dx-service-config-'));
  try {
    const outfile = join(scratch, 'config.mjs');
    await esbuild.build({
      entryPoints: [path],
      outfile,
      bundle: true,
      format: 'esm',
      platform: 'node',
      conditions: CONDITIONS,
      logLevel: 'silent',
    });
    const module: { default?: unknown } = await import(pathToFileURL(outfile).href);
    if (!Service.isConfig(module.default)) {
      throw new BuildError(`${path} does not default-export Service.config.`);
    }
    return module.default;
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
};

/** The version a build publishes: the project's `package.json` version unless one is given. */
const versionOf = async (dir: string, version?: string): Promise<string> => {
  if (version) {
    return version;
  }
  const packageJson = join(dir, 'package.json');
  if (existsSync(packageJson)) {
    const { version: declared }: { version?: unknown } = JSON.parse(await readFile(packageJson, 'utf8'));
    if (typeof declared === 'string') {
      return declared;
    }
  }
  return '0.0.0';
};

/** The adapter's own module, in source or as built, beside this one. */
const adapterModule = (): string =>
  fileURLToPath(
    new URL(import.meta.url.endsWith('.ts') ? './ServiceAdapter.ts' : './ServiceAdapter.mjs', import.meta.url),
  );

/** Bundles one entry into a single ES module for Worker Loader, leaving the runtime's own modules external. */
const bundle = async (entry: { path: string } | { contents: string; resolveDir: string }): Promise<Uint8Array> => {
  const result = await esbuild.build({
    ...('path' in entry
      ? { entryPoints: [entry.path] }
      : {
          stdin: {
            contents: entry.contents,
            resolveDir: entry.resolveDir,
            loader: 'ts',
            sourcefile: 'service-entry.ts',
          },
        }),
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    conditions: CONDITIONS,
    mainFields: ['module', 'main'],
    external: ['cloudflare:*', 'node:*'],
    logLevel: 'silent',
  });
  return result.outputFiles[0].contents;
};

/**
 * The entry of a `dxos` service: the adapter turns the module's providers into one `WorkerEntrypoint` per contract, each
 * exported under the name the manifest gives it.
 */
const dxosEntry = (configPath: string, mainPath: string, names: readonly string[]): string => `
import { WorkerEntrypoint } from 'cloudflare:workers';
import { entrypoints } from ${JSON.stringify(adapterModule())};
import exported from ${JSON.stringify(mainPath)};
import config from ${JSON.stringify(configPath)};

const classes = entrypoints(WorkerEntrypoint, exported, config.contracts);
${names.map((name) => `export const ${name} = classes[${JSON.stringify(name)}];`).join('\n')}

export default {
  fetch: () => new Response('A DXOS service is called through its entrypoints.', { status: 404 }),
};
`;

const listFiles = async (root: string, dir = root): Promise<File[]> => {
  const files: File[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(root, path)));
    } else if (/\.(m?js|wasm)$/.test(entry.name)) {
      files.push({ path: relative(root, path), content: await readFile(path) });
    }
  }
  return files;
};

export type BuildOptions = {
  /** Defaults to the project's `package.json` version. */
  readonly version?: string;
  /** Writes nothing to the project when false. */
  readonly write?: boolean;
};

/** Builds a service project into the modules and manifest the registry stores. */
export const build = async (dir: string, options: BuildOptions = {}): Promise<Build> => {
  const root = resolve(dir);
  const configPath = findConfig(root);
  if (!configPath) {
    throw new BuildError(`No dx.config.ts in ${root}.`);
  }
  const config = await loadConfig(root);
  const version = await versionOf(root, options.version);
  const encoder = new TextEncoder();

  let modules: File[] = [];
  let manifest: ServiceManifest.Manifest;
  switch (config.runtime.kind) {
    case 'dxos': {
      const entrypoints = Object.fromEntries(
        config.contracts.map((contract) => [contract.key, Service.entrypointName(contract.key)]),
      );
      const contents = dxosEntry(configPath, resolve(root, config.runtime.main), Object.values(entrypoints));
      modules = [{ path: ServiceManifest.MAIN_MODULE, content: await bundle({ contents, resolveDir: root }) }];
      manifest = ServiceManifest.fromConfig(config, version, entrypoints);
      break;
    }
    case 'worker': {
      if (config.runtime.build) {
        execSync(config.runtime.build.command, { cwd: root, stdio: 'inherit' });
        modules = await listFiles(resolve(root, config.runtime.build.output));
        if (!modules.some((file) => file.path === ServiceManifest.MAIN_MODULE)) {
          throw new BuildError(`${config.runtime.build.command} left no ${ServiceManifest.MAIN_MODULE} in its output.`);
        }
      } else {
        modules = [
          { path: ServiceManifest.MAIN_MODULE, content: await bundle({ path: resolve(root, config.runtime.main) }) },
        ];
      }
      manifest = ServiceManifest.fromConfig(config, version);
      break;
    }
    case 'external': {
      manifest = ServiceManifest.fromConfig(config, version);
      break;
    }
  }

  const files: File[] = [
    ...modules,
    { path: ServiceManifest.FILENAME, content: encoder.encode(JSON.stringify(manifest, null, 2)) },
  ];
  if (options.write !== false) {
    const out = join(root, OUT_DIR);
    await rm(out, { recursive: true, force: true });
    for (const file of files) {
      await mkdir(dirname(join(out, file.path)), { recursive: true });
      await writeFile(join(out, file.path), file.content);
    }
  }
  return { dir: root, config, manifest, files };
};
