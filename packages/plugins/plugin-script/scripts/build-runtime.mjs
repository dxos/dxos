//
// Copyright 2026 DXOS.org
//

// Bundles every module a deployed script may import into `out/vendor`, one file per module specifier,
// for `upload-runtime.mjs` to publish. The deploy bundler fetches these by URL and inlines them.

import { build } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';

import { SCRIPT_RUNTIME_PACKAGES } from '../src/util/runtime.ts';

const OUTDIR = './out/vendor';
const CONDITIONS = ['workerd', 'worker', 'browser'];

// `effect/schema` is a barrel of modules vendored on their own, and its output path differs from `effect/Schema`
// only in case, which a case-insensitive disk (macOS) cannot hold.
const EXCLUDED = new Set(['effect/schema']);

/** Splits a module specifier into its package name and subpath (`''` for the package root). */
const splitSpecifier = (specifier) => {
  const parts = specifier.split('/');
  const nameLength = specifier.startsWith('@') ? 2 : 1;
  return { name: parts.slice(0, nameLength).join('/'), subpath: parts.slice(nameLength).join('/') };
};

/** Finds a package's directory by walking up the `node_modules` chain from the working directory. */
const findPackageDir = async (name) => {
  for (let dir = process.cwd(); ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, 'node_modules', name);
    try {
      await fs.access(path.join(candidate, 'package.json'));
      return candidate;
    } catch {
      if (dir === path.dirname(dir)) {
        throw new Error(`Package not found from ${process.cwd()}: ${name}`);
      }
    }
  }
};

/** The file pattern an export points at under the conditions the runtime bundles for. */
const pickTarget = (target) => {
  if (target === null || typeof target === 'string') {
    return target;
  }
  for (const condition of [...CONDITIONS, 'import', 'default']) {
    if (condition in target) {
      return pickTarget(target[condition]);
    }
  }
  return undefined;
};

const listFiles = async (dir) => {
  const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
  return entries.filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name));
};

/** Matches a value against an export pattern, returning what `*` stands for (`''` for a pattern without one). */
const patternMatcher = (pattern) => {
  if (!pattern.includes('*')) {
    return (value) => (value === pattern ? '' : undefined);
  }
  const [prefix, suffix] = pattern.split('*');
  return (value) =>
    value.length >= prefix.length + suffix.length && value.startsWith(prefix) && value.endsWith(suffix)
      ? value.slice(prefix.length, value.length - suffix.length)
      : undefined;
};

/**
 * Every module specifier a package exports, expanding subpath patterns (`./*`, as Effect 4 publishes) against
 * the files on disk and dropping the subpaths the package blocks with a `null` target.
 */
const resolveExports = async (name) => {
  const dir = await findPackageDir(name);
  const { exports } = JSON.parse(await fs.readFile(path.join(dir, 'package.json'), 'utf-8'));
  if (
    exports === undefined ||
    typeof exports === 'string' ||
    Object.keys(exports).every((key) => !key.startsWith('.'))
  ) {
    return [name];
  }

  const entries = Object.entries(exports)
    .filter(([key]) => key.startsWith('.') && key !== './package.json')
    .map(([key, target]) => [key, pickTarget(target)]);
  const blocked = entries.filter(([key, target]) => target === null).map(([key]) => patternMatcher(key));
  const isBlocked = (key) => blocked.some((match) => match(key) !== undefined);

  const keys = new Set();
  for (const [key, target] of entries) {
    if (typeof target !== 'string') {
      continue;
    }
    if (!key.includes('*')) {
      keys.add(key);
      continue;
    }
    const matchTarget = patternMatcher(target);
    const root = path.join(dir, target.slice(0, target.indexOf('*')));
    for (const file of await listFiles(root)) {
      const star = matchTarget(`./${path.relative(dir, file)}`);
      if (star !== undefined && !star.endsWith('.d')) {
        keys.add(key.replace('*', star));
      }
    }
  }

  return [...keys].filter((key) => !isBlocked(key)).map((key) => (key === '.' ? name : `${name}/${key.slice(2)}`));
};

const specifiers = (
  await Promise.all(
    SCRIPT_RUNTIME_PACKAGES.map((specifier) =>
      splitSpecifier(specifier).subpath ? [specifier] : resolveExports(specifier),
    ),
  )
)
  .flat()
  .filter((specifier) => !EXCLUDED.has(specifier));

await fs.rm(OUTDIR, { recursive: true, force: true });

await build({
  entryPoints: Object.fromEntries(specifiers.map((specifier) => [specifier, specifier])),
  bundle: true,
  splitting: true,
  format: 'esm',
  platform: 'browser',
  conditions: CONDITIONS,
  // node:* modules are provided by workerd's Node.js compat layer at runtime.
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
  outdir: OUTDIR,
  chunkNames: 'internal/[name]-[hash]',
  assetNames: 'internal/[name]-[hash]',
});

console.log(`Bundled ${specifiers.length} modules into ${OUTDIR}.`);

/**
 * Imports the builtin directly for each `@dxos/node-std` module that is only `export * from 'node:<name>'` under
 * `workerd`: once two entries share such a module in a split chunk, esbuild no longer sees the star re-export's
 * names and rejects every named import from it.
 */
function nodeStdBuiltinsPlugin() {
  return {
    name: 'node-std-builtins',
    setup(build) {
      build.onResolve({ filter: /^@dxos\/node-std\/(assert|buffer|crypto|events|path|stream|util)$/ }, (args) => ({
        path: `node:${args.path.slice('@dxos/node-std/'.length)}`,
        external: true,
      }));
    },
  };
}

function rawImportPlugin() {
  return {
    name: 'raw-import',
    setup(build) {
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
        contents: `export default ${JSON.stringify(await fs.readFile(args.path, 'utf-8'))};`,
        loader: 'js',
      }));
    },
  };
}
