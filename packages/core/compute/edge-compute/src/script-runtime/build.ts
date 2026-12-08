//
// Copyright 2026 DXOS.org
//

import { type Plugin, build } from 'esbuild';
import { access, readdir, readFile, rm } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';

import { SCRIPT_RUNTIME_PACKAGES } from './packages.ts';
import { splitSpecifier } from './specifier.ts';

const CONDITIONS = ['workerd', 'worker', 'browser'];

// `effect/schema` is a barrel of modules vendored on their own, and its output path differs from `effect/Schema`
// only in case, which a case-insensitive disk (macOS) cannot hold.
// `@dxos/pipeline-email/testing` imports `hyparquet`, a devDependency, so it does not resolve outside dxos.
const EXCLUDED = new Set(['effect/schema', '@dxos/pipeline-email/testing']);

export type BuildScriptRuntimeOptions = {
  /** Directory the runtime is written to, one file per module specifier; emptied first. */
  outdir: string;
  /**
   * Directory whose `node_modules` chain resolves every package in {@link SCRIPT_RUNTIME_PACKAGES}; its `package.json`
   * must pass {@link getMissingScriptRuntimeDependencies}.
   */
  resolveDir: string;
};

export type BuildScriptRuntimeResult = {
  /** Every module specifier the runtime serves. */
  specifiers: string[];
};

/**
 * Bundles every module a deployed script may import into `outdir`, one file per specifier plus shared chunks
 * under `internal/`, for the deploy bundler (`bundleFunction`) to fetch by URL and inline.
 */
export const buildScriptRuntime = async ({
  outdir,
  resolveDir,
}: BuildScriptRuntimeOptions): Promise<BuildScriptRuntimeResult> => {
  const specifiers = (
    await Promise.all(
      SCRIPT_RUNTIME_PACKAGES.map((specifier) =>
        splitSpecifier(specifier).subpath ? [specifier] : resolveExports(resolveDir, specifier),
      ),
    )
  )
    .flat()
    .filter((specifier) => !EXCLUDED.has(specifier));

  await rm(outdir, { recursive: true, force: true });
  await build({
    entryPoints: Object.fromEntries(specifiers.map((specifier) => [specifier, specifier])),
    absWorkingDir: resolveDir,
    bundle: true,
    splitting: true,
    format: 'esm',
    platform: 'browser',
    conditions: CONDITIONS,
    // workerd's Node.js compatibility layer provides `node:*` at runtime.
    external: ['node:*'],
    logLevel: 'error',
    plugins: [nodeStdBuiltinsPlugin(), rawImportPlugin()],
    loader: {
      '.css': 'empty',
      '.pcss': 'empty',
      '.scss': 'empty',
      '.sass': 'empty',
      '.wasm': 'copy',
    },
    outdir,
    chunkNames: 'internal/[name]-[hash]',
    assetNames: 'internal/[name]-[hash]',
  });

  return { specifiers };
};

/** Finds a package's directory by walking up the `node_modules` chain from `resolveDir`. */
const findPackageDir = async (resolveDir: string, name: string): Promise<string> => {
  for (let dir = resolveDir; ; dir = dirname(dir)) {
    const candidate = join(dir, 'node_modules', name);
    try {
      await access(join(candidate, 'package.json'));
      return candidate;
    } catch {
      if (dir === dirname(dir)) {
        throw new Error(`Package not found from ${resolveDir}: ${name}`);
      }
    }
  }
};

type ExportTarget = string | null | { [condition: string]: ExportTarget };

const isExportTarget = (value: unknown): value is ExportTarget =>
  value === null ||
  typeof value === 'string' ||
  (typeof value === 'object' && Object.values(value).every(isExportTarget));

const ACTIVE_CONDITIONS = new Set([...CONDITIONS, 'import', 'default']);

/**
 * The file pattern an export points at under the conditions the runtime bundles for. Walks the target's keys in their
 * own order, as Node and esbuild do, so a package listing `browser` before `workerd` resolves to the same file here.
 */
const pickTarget = (target: ExportTarget): string | null | undefined => {
  if (target === null || typeof target === 'string') {
    return target;
  }
  for (const [condition, next] of Object.entries(target)) {
    if (ACTIVE_CONDITIONS.has(condition)) {
      const picked = pickTarget(next);
      if (picked !== undefined) {
        return picked;
      }
    }
  }
  return undefined;
};

const listFiles = async (dir: string): Promise<string[]> => {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
  return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
};

/** Matches a value against an export pattern, returning what `*` stands for (`''` for a pattern without one). */
const patternMatcher = (pattern: string) => {
  if (!pattern.includes('*')) {
    return (value: string) => (value === pattern ? '' : undefined);
  }
  const [prefix, suffix] = pattern.split('*');
  return (value: string) =>
    value.length >= prefix.length + suffix.length && value.startsWith(prefix) && value.endsWith(suffix)
      ? value.slice(prefix.length, value.length - suffix.length)
      : undefined;
};

/**
 * Every module specifier a package exports, expanding subpath patterns (`./*`, as Effect 4 publishes) against
 * the files on disk and dropping the subpaths the package blocks with a `null` target.
 */
const resolveExports = async (resolveDir: string, name: string): Promise<string[]> => {
  const dir = await findPackageDir(resolveDir, name);
  const packageJson: unknown = JSON.parse(await readFile(join(dir, 'package.json'), 'utf-8'));
  const exports =
    typeof packageJson === 'object' && packageJson !== null && 'exports' in packageJson
      ? packageJson.exports
      : undefined;
  if (typeof exports !== 'object' || exports === null || Object.keys(exports).every((key) => !key.startsWith('.'))) {
    return [name];
  }

  const entries = Object.entries(exports)
    .filter(([key]) => key.startsWith('.') && key !== './package.json')
    .flatMap(([key, target]) => (isExportTarget(target) ? [[key, pickTarget(target)] as const] : []));
  const blocked = entries.filter(([, target]) => target === null).map(([key]) => patternMatcher(key));
  const isBlocked = (key: string) => blocked.some((match) => match(key) !== undefined);

  const keys = new Set<string>();
  for (const [key, target] of entries) {
    if (typeof target !== 'string') {
      continue;
    }
    if (!key.includes('*')) {
      keys.add(key);
      continue;
    }
    const matchTarget = patternMatcher(target);
    const root = join(dir, target.slice(0, target.indexOf('*')));
    for (const file of await listFiles(root)) {
      const star = matchTarget(`./${relative(dir, file)}`);
      if (star !== undefined && !star.endsWith('.d')) {
        keys.add(key.replace('*', star));
      }
    }
  }

  return [...keys].filter((key) => !isBlocked(key)).map((key) => (key === '.' ? name : `${name}/${key.slice(2)}`));
};

/**
 * Imports the builtin directly for each `@dxos/node-std` module that is only `export * from 'node:<name>'` under
 * `workerd`: once two entries share such a module in a split chunk, esbuild no longer sees the star re-export's
 * names and rejects every named import from it.
 */
const nodeStdBuiltinsPlugin = (): Plugin => ({
  name: 'node-std-builtins',
  setup: (build) => {
    build.onResolve({ filter: /^@dxos\/node-std\/(assert|buffer|crypto|events|path|stream|util)$/ }, (args) => ({
      path: `node:${args.path.slice('@dxos/node-std/'.length)}`,
      external: true,
    }));
  },
});

/** Loads `?raw` imports as their text, as Vite does. */
const rawImportPlugin = (): Plugin => ({
  name: 'raw-import',
  setup: (build) => {
    build.onResolve({ filter: /\?raw$/ }, async (args) => {
      const resolved = await build.resolve(args.path.replace(/\?raw$/, ''), {
        importer: args.importer,
        kind: args.kind,
        resolveDir: args.resolveDir,
      });
      if (resolved.errors.length > 0) {
        return { errors: resolved.errors };
      }
      return { path: resolved.path, namespace: 'raw-import' };
    });

    build.onLoad({ filter: /.*/, namespace: 'raw-import' }, async (args) => ({
      contents: `export default ${JSON.stringify(await readFile(args.path, 'utf-8'))};`,
      loader: 'js',
    }));
  },
});
