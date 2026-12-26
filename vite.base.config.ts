//
// Copyright 2026 DXOS.org
//

import inject from '@rollup/plugin-inject';
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path, { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import pkgUp from 'pkg-up';
// Vite 8 ships rolldown as its bundler by default (no `rolldown-vite` shim needed).
import { type Plugin, type PluginOption, type UserConfig, defineConfig as viteDefineConfig } from 'vite';
import Inspect from 'vite-plugin-inspect';
import solid from 'vite-plugin-solid';
import WasmPlugin from 'vite-plugin-wasm';
import { type UserWorkspaceConfig, type ViteUserConfig, defineProject } from 'vitest/config';
import type { BrowserCommand, Reporter, TestModule, TestRunEndReason } from 'vitest/node';

import { FixGracefulFsPlugin, NodeExternalPlugin } from '@dxos/esbuild-plugins';
import PluginImportSource from '@dxos/vite-plugin-import-source';
import { ModuleUrlPlugin } from '@dxos/vite-plugin-module-url';

// NOTE: Imported by relative path on purpose. Going through `@dxos/vite-plugin-log`
// would force every package's `:test`/`:test-browser`/`:test-storybook` task to
// build the plugin first, which introduces a moon dep cycle through @dxos/log
// (vite-plugin-log -> log -> ... -> log:test -> vite-plugin-log).
// By relative path for the same reason: every package's tests would otherwise build it first.
import { createQaReporter } from './packages/common/qa/src/node/vitest-reporter.ts';
import { DxosLogPlugin } from './tools/vite-plugin-log/src/plugin.ts';
import { TEST_TAGS } from './vitest.tags.ts';

export { TEST_TAGS };

// Mirror of `@dxos/node-std`'s `MODULES` list. Inlined to avoid a build-order cycle:
// importing from the package would require it to be built before any consumer can run
// `vite build`, which is impossible for node-std itself.
const NODE_STD_MODULES = [
  'fs/promises',
  'assert',
  'buffer',
  'crypto',
  'events',
  'fs',
  'path',
  'process',
  'stream',
  'util',
];

// Free-identifier globals `@dxos/node-std/inject-globals` re-exports, for the `importGlobals`
// option. Keep in sync with packages/common/node-std/src/inject-globals.js.
const NODE_STD_GLOBALS = Object.fromEntries(
  ['global', 'Buffer', 'process'].map((name) => [name, ['@dxos/node-std/inject-globals', name]]),
);

// This file sits at the workspace root. `import.meta.dirname` rather than `__dirname` so the file
// loads unchanged under vite's native config loader, where it is a real ESM module in node.
const workspaceRoot = import.meta.dirname;

const isDebug = !!process.env.VITEST_DEBUG;
const xmlReport = Boolean(process.env.VITEST_XML_REPORT);
const DEBUG_TIMEOUT_MS = 3_600_000;

// Env-gated node-test instrumentation (opt-in; unset → config byte-identical to today).
// DESIGN: .agents/projects/test-profiling-leaks/DESIGN.md.
//   DX_PROFILE_TESTS[=dir] — emit a V8 `.cpuprofile` via Node `--cpu-prof` (dir default ./profiles).
//   DX_DEBUG_LEAKS         — before/after heap snapshots + per-test heapUsed samples of a single suite.
// Both need the tests to run on a fork's main thread, so instrumentation forces `pool: 'forks'` with
// a single non-isolated process: `--cpu-prof`/`--expose-gc` (passed via `execArgv`) apply to the
// process main thread, which under the default worker-per-file isolation is not where tests run.
const CPU_PROFILE_DIR = process.env.DX_PROFILE_TESTS
  ? process.env.DX_PROFILE_TESTS === '1'
    ? './profiles'
    : process.env.DX_PROFILE_TESTS
  : undefined;
const DEBUG_LEAKS = !!process.env.DX_DEBUG_LEAKS;
const TEST_INSTRUMENTED = Boolean(CPU_PROFILE_DIR) || DEBUG_LEAKS;
// `execArgv` / `isolate` / `fileParallelism` / `maxWorkers` are top-level test options in vitest 4
// (the v3 `poolOptions.forks.{singleFork,execArgv}` nesting was removed). A single, non-isolated,
// non-parallel fork runs the whole suite in one persistent process — one coherent profile / snapshot pair.
const TEST_INSTRUMENT_EXEC_ARGV = [
  ...(CPU_PROFILE_DIR ? ['--cpu-prof', `--cpu-prof-dir=${CPU_PROFILE_DIR}`] : []),
  ...(DEBUG_LEAKS ? ['--expose-gc'] : []),
];
const VITEST_LEAK_SETUP = new URL('./tools/vitest/leak-setup.ts', import.meta.url).pathname;

// Node-only Vitest NDJSON file sink (@dxos/vite-plugin-log/vitest). Relative paths avoid a moon dep cycle.
const VITEST_LOG_GLOBAL_SETUP = new URL('./tools/vite-plugin-log/src/vitest/global-setup.ts', import.meta.url).pathname;
const VITEST_LOG_SETUP = new URL('./tools/vite-plugin-log/src/vitest/setup.ts', import.meta.url).pathname;

// Browser tests have no filesystem, so `@dxos/log` entries are POSTed to the `DxosLogPlugin` dev-server
// sink (page realm installs the runtime via this setup file; worker realms via the plugin's worker-entry
// injection). Output lands in `<package>/test-browser.log` (NDJSON, `query-logs`-compatible).
const VITEST_BROWSER_LOG_SETUP = new URL('./tools/vite-plugin-log/src/vitest/browser-setup.ts', import.meta.url)
  .pathname;
const BROWSER_LOG_FILE = 'test-browser.log';
const BROWSER_LOG_FILTER = process.env.DX_TEST_LOG_FILTER ?? process.env.LOG_FILTER ?? 'debug';

// Browser/storybook tests transitively import `@anthropic-ai/tokenizer` via
// `@dxos/ai`, which pulls in `tiktoken/lite` — a WASM bundle whose top-level
// `await` cannot be rewrapped by esbuild's dep pre-bundler. Composer-app's
// vite.config.ts aliases it to an empty stub for the same reason. None of
// the browser tests actually tokenize, so the alias is safe.
const TIKTOKEN_STUB = new URL('./vitest/tiktoken-stub.mjs', import.meta.url).pathname;
const TIKTOKEN_ALIAS = { 'tiktoken/lite': TIKTOKEN_STUB };

// Default Workers runtime compatibility for the opt-in `workerd` vitest project. `nodejs_compat`
// exposes the Node.js built-ins (`node:crypto`, `node:buffer`, …) that @dxos packages resolve to,
// mirroring what production DXOS functions run against on Cloudflare. Overridable per package.
// Pinned to the EDGE operation-service's date: before native `node:os` the pool falls back to a
// polyfill that crashes workerd on load, and `@dxos/log` (via chalk) imports it.
const WORKERD_COMPATIBILITY_DATE = '2026-03-17';
const WORKERD_COMPATIBILITY_FLAGS = ['nodejs_compat'];

// ---------------------------------------------------------------------------
// Library build plugins
// ---------------------------------------------------------------------------

/**
 * Remaps `node:*` and bare Node.js built-ins to `@dxos/node-std/*` externals.
 * Lets browser consumers resolve polyfills via their app's alias config.
 *
 * `isBundled` exempts a specifier the package asked to inline, so a `bundle` entry that shadows a
 * stdlib name (`events`, `buffer`, `util`, …) still resolves to the npm package.
 */
export const DxNodeStdPlugin = (isBundled: (id: string) => boolean = () => false): Plugin => ({
  name: 'DxNodeStd',
  enforce: 'pre',
  resolveId(id) {
    // A package that asked to inline a stdlib-shadowing package (`events`, `buffer`, `util`, …)
    // means the npm package of that name, so the remap below must not claim it first — the
    // esbuild pipeline only ever remapped `node:`-prefixed specifiers for this reason. Otherwise
    // the inlined copy reaches `@dxos/node-std/events` through a `require()` no bundler rewrites.
    if (isBundled(id)) {
      return null;
    }
    if (id.startsWith('node:')) {
      const mod = id.slice(5);
      if (NODE_STD_MODULES.includes(mod)) {
        return { id: `@dxos/node-std/${mod}`, external: true };
      }
      // Other `node:*` (child_process, http, os, net, …) stay as `node:*` literals
      // so downstream bundlers (esbuild, the consuming app's vite) can decide how to
      // resolve them. Returning `id` here defeats vite's library-mode default that
      // rewrites them to the unloadable `__vite-browser-external` placeholder.
      return { id, external: true };
    }
    if (NODE_STD_MODULES.includes(id)) {
      return { id: `@dxos/node-std/${id}`, external: true };
    }
  },
});

/**
 * Hoists `require()` of an external out of inlined CommonJS into a real ESM import.
 *
 * Rolldown wraps each inlined CJS module in a `__commonJSMin` factory and leaves its
 * `require("pkg")` calls verbatim, guarded by a `__require` shim that throws in any realm without
 * `require` — so a browser consumer of the bundle dies on the first such call ("Calling `require`
 * for X in an environment that doesn't expose the `require` function"). The calls sit inside the
 * factory bodies rather than at the top level, which is why rolldown's own
 * `esmExternalRequirePlugin` cannot lift them.
 *
 * Rewriting the emitted chunk is what the retired `dx-compile` did for the same reason, and the
 * hoist is safe for the same reason: a factory body runs after module initialization, so the
 * binding it reads is already populated.
 */
export const DxHoistRequirePlugin = (): Plugin => {
  // The two forms rolldown emits. Destructuring (`var { a, b } = ...`) reads named exports, so it
  // needs a namespace import; a single binding (`var X = ...`) is the whole `module.exports`, so it
  // needs a DEFAULT import — `inherits` and friends are bare `module.exports = fn`, and a namespace
  // object in their place fails as `inherits is not a function`.
  const NAMED_REQUIRE = /var \{[\s\S]+?\} = __require\("(.+?)"\)/g;
  const DEFAULT_REQUIRE = /var [^{}\n]+? = __require\("(.+?)"\)/g;
  const slug = (specifier: string) => specifier.replace(/[^a-zA-Z0-9]/g, '_');
  const namespaceId = (specifier: string) => `__dx_req_ns_${slug(specifier)}`;
  const defaultId = (specifier: string) => `__dx_req_default_${slug(specifier)}`;

  return {
    name: 'DxHoistRequire',
    apply: 'build',
    renderChunk(code) {
      if (!code.includes('__require("')) {
        return null;
      }
      const namespaces = new Set<string>();
      const defaults = new Set<string>();
      // Destructuring first: its pattern is the narrower of the two, and the single-binding pattern
      // would otherwise also match the head of a destructuring statement.
      let out = code.replace(NAMED_REQUIRE, (match, specifier: string) => {
        namespaces.add(specifier);
        return match.replace(`__require("${specifier}")`, namespaceId(specifier));
      });
      out = out.replace(DEFAULT_REQUIRE, (match, specifier: string) => {
        defaults.add(specifier);
        return match.replace(`__require("${specifier}")`, defaultId(specifier));
      });
      if (namespaces.size === 0 && defaults.size === 0) {
        return null;
      }
      const imports = [
        ...[...namespaces].map((specifier) => `import * as ${namespaceId(specifier)} from '${specifier}';`),
        ...[...defaults].map((specifier) => `import ${defaultId(specifier)} from '${specifier}';`),
      ].join('\n');
      return { code: `${imports}\n${out}`, map: null };
    },
  };
};

/**
 * Rewrites import specifiers per an alias map, then hands the result back to normal resolution
 * so a rewritten bare specifier is externalized under its new name.
 *
 * Not `resolve.alias`: vite's alias plugin only rewrites ids it goes on to resolve, and the
 * library build externalizes bare specifiers before that happens — so an aliased external
 * (`@effect/wa-sqlite` -> `@dxos/wa-sqlite`) stayed in the output under its original name.
 */
export const DxAliasPlugin = (alias: Record<string, string>, isBundled: (id: string) => boolean): Plugin => ({
  name: 'DxAlias',
  enforce: 'pre',
  async resolveId(id, importer, options) {
    const key = Object.keys(alias).find((name) => id === name || id.startsWith(`${name}/`));
    if (!key) {
      return null;
    }
    const aliased = alias[key] + id.slice(key.length);
    // A relative target names a file in the aliasing package, not one next to whichever
    // (often third-party) module did the import.
    if (aliased.startsWith('.')) {
      return this.resolve(path.resolve(process.cwd(), aliased), importer, { ...options, skipSelf: true });
    }
    // `node:*` goes back through `DxNodeStdPlugin`, which decides between a `@dxos/node-std`
    // polyfill and a bare `node:` external.
    if (aliased.startsWith('/') || aliased.startsWith('node:') || isBundled(aliased)) {
      return this.resolve(aliased, importer, { ...options, skipSelf: true });
    }
    return { id: aliased, external: true };
  },
});

/**
 * Emits `?url` / `?inline` asset imports as separate files in `dist/lib/assets/` instead of
 * base64-inlining them into the JS bundle. Leaves `?raw` alone — those import the file's
 * text content as a string literal and are handled by vite's built-in `?raw` loader.
 *
 * Vite's library mode (`build.lib`) ignores `assetsInlineLimit` for `?url` imports and
 * always returns a base64 data URI — fine for small icons, ruinous for the 50 MB of
 * `.m4a` soundscapes in @dxos/plugin-zen. This plugin runs `enforce: 'pre'` so it
 * intercepts the import before vite's asset handler does. The output is a small JS
 * module that re-exports the emitted URL via `import.meta.ROLLUP_FILE_URL_*`, which
 * resolves to the relative path of the emitted asset at consumer-bundling time.
 */
export const DxRawAssetsPlugin = (): Plugin => {
  const ASSET_QUERY = /\?(url|inline)(?:$|&)/;
  return {
    name: 'DxRawAssets',
    enforce: 'pre',
    async resolveId(id, importer) {
      if (!ASSET_QUERY.test(id)) {
        return null;
      }
      // Resolve the file relative to its importer so the next `load` can read it.
      const cleanId = id.replace(/\?.*$/, '');
      const resolved = await this.resolve(cleanId, importer, { skipSelf: true });
      if (!resolved) {
        return null;
      }
      return `${resolved.id}${id.slice(cleanId.length)}\0?dx-raw-asset`;
    },
    async load(id) {
      if (!id.endsWith('\0?dx-raw-asset')) {
        return null;
      }
      const filePath = id.slice(0, -'\0?dx-raw-asset'.length).replace(/\?.*$/, '');
      const fs = await import('node:fs/promises');
      const path = await import('node:path');
      const source = await fs.readFile(filePath);
      const fileName = path.basename(filePath);
      const refId = this.emitFile({ type: 'asset', name: fileName, source });
      // `import.meta.ROLLUP_FILE_URL_<refId>` resolves to the relative URL of the
      // emitted asset at chunk-render time.
      return `export default import.meta.ROLLUP_FILE_URL_${refId};`;
    },
  };
};

const execFileAsync = promisify(execFile);

/** Matches TypeScript diagnostic file paths, including `../` segments and multi-part extensions. */
const DIAGNOSTIC_FILE = String.raw`[\w./-]+\.[A-Za-z0-9]+(?:\.[A-Za-z0-9]+)*`;

const ANSI = String.raw`\x1B\[[0-9;]*m`;

const ansiGap = String.raw`(?:${ANSI})*`;

/**
 * Rewrite compiler diagnostic paths from package-relative to repo-relative so moon/IDE output
 * is clickable from the monorepo root. Handles classic `(line,col):`, pretty `:line:col -`,
 * related-location lines, summary footers, and ANSI color codes from pretty mode.
 */
const rewriteDiagnosticPaths = (output: string, cwd: string, repoRoot: string): string => {
  const toRepoPath = (filePath: string): string => path.relative(repoRoot, path.resolve(cwd, filePath));

  const classic = new RegExp(String.raw`^(${DIAGNOSTIC_FILE})\((\d+),(\d+)\):`, 'gm');
  const pretty = new RegExp(
    String.raw`^(\s*)${ansiGap}(${DIAGNOSTIC_FILE})${ansiGap}:${ansiGap}(\d+)${ansiGap}:${ansiGap}(\d+)${ansiGap} -`,
    'gm',
  );
  const summary = new RegExp(String.raw`starting at: ${ansiGap}(${DIAGNOSTIC_FILE})${ansiGap}:(\d+)`, 'g');

  return output
    .replace(classic, (_, filePath, line, col) => `${toRepoPath(filePath)}(${line},${col}):`)
    .replace(pretty, (_, indent, filePath, line, col) => `${indent}${toRepoPath(filePath)}:${line}:${col} -`)
    .replace(summary, (_, filePath, line) => `starting at: ${toRepoPath(filePath)}:${line}`);
};

/**
 * Declaration emit: clean `dist/types/` then run `tsc`.
 *
 * The clean is not housekeeping — a surviving `tsconfig.tsbuildinfo` makes an incremental
 * `tsc` consider the (already deleted by vite) outputs up to date and emit nothing at all,
 * so the package ships a `types` entry pointing at a missing file.
 */
const runDeclarationBuild = async (): Promise<void> => {
  await rm(join(process.cwd(), 'dist/types'), { recursive: true, force: true });
  try {
    // The workspace bin directly, not `pnpm exec`: the wrapper adds ~0.3 s to each of ~370 package builds.
    const { stdout, stderr } = await execFileAsync(join(workspaceRoot, 'node_modules/.bin/tsc'), []);
    if (stdout.length > 0) {
      process.stdout.write(rewriteDiagnosticPaths(stdout, process.cwd(), workspaceRoot));
    }
    if (stderr.length > 0) {
      process.stderr.write(rewriteDiagnosticPaths(stderr, process.cwd(), workspaceRoot));
    }
  } catch (error) {
    // execFileAsync captures the subprocess stdio on the rejected value; without this,
    // rolldown swallows the compiler's actual diagnostic output and the plugin error carries only
    // a generic exit-code message.
    const err = error as { stdout?: string; stderr?: string };
    if (err.stdout && err.stdout.length > 0) {
      process.stdout.write(rewriteDiagnosticPaths(err.stdout, process.cwd(), workspaceRoot));
    }
    if (err.stderr && err.stderr.length > 0) {
      process.stderr.write(rewriteDiagnosticPaths(err.stderr, process.cwd(), workspaceRoot));
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`tsc failed: ${message} cwd=${process.cwd()}`);
  }
  assertDeclarationsEmitted(process.cwd());
};

/**
 * Fails the build when a `dist/types/` path that `package.json` declares (`types`, or a `types`
 * condition under `exports`/`imports`) is missing after `tsc`.
 *
 * moon only checks that a directory output exists before it archives, so an empty or partial
 * `dist/types/` would otherwise be uploaded to the remote cache and break every consumer with TS7016.
 */
const assertDeclarationsEmitted = (cwd: string): void => {
  const pkgPath = join(cwd, 'package.json');
  if (!existsSync(pkgPath)) {
    return;
  }

  const { types, exports, imports } = JSON.parse(readFileSync(pkgPath, 'utf8'));
  const declared = new Set<string>();
  const collect = (node: unknown): void => {
    if (node === null || typeof node !== 'object') {
      return;
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === 'types' && typeof value === 'string') {
        declared.add(value);
      } else {
        collect(value);
      }
    }
  };
  if (typeof types === 'string') {
    declared.add(types);
  }
  collect(exports);
  collect(imports);

  const missing = [...declared]
    .map((declaredPath) => path.posix.normalize(declaredPath))
    .filter((declaredPath) => declaredPath.startsWith('dist/types/') && !existsSync(join(cwd, declaredPath)));
  if (missing.length > 0) {
    const message =
      `tsc emitted no declaration for ${missing.join(', ')} (declared in package.json) cwd=${cwd}; ` +
      'refusing to finish a build whose dist/types/ is incomplete.';
    // The build task runs with `--logLevel silent`, which drops the plugin error's message.
    process.stderr.write(`${message}\n`);
    throw new Error(message);
  }
};

/**
 * Rewrites bare specifiers in `new Worker(new URL('@dxos/...', import.meta.url))` /
 * `new SharedWorker(...)` patterns to absolute file paths so vite's built-in
 * `vite:worker-import-meta-url` plugin can resolve them.
 *
 * Vite's worker plugin treats the URL argument as a filesystem path relative to
 * the importer, not as a module specifier. Bare specifiers like
 * `@dxos/client/dedicated-worker` end up interpreted as
 * `src/testing/@dxos/client/dedicated-worker` and fail to resolve. This plugin
 * pre-resolves such specifiers through vite's normal module resolver and
 * substitutes the resolved absolute path into the source before the worker
 * plugin scans it.
 */
export const DxWorkerResolvePlugin = (): Plugin => {
  const NEW_WORKER =
    /new\s+(?:Shared)?Worker\s*\(\s*new\s+URL\s*\(\s*['"](@dxos\/[^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g;
  // Cache resolved (packageDir, source-relative) per package to avoid re-reading package.json.
  const pkgSourceCache = new Map<string, Record<string, string>>();
  return {
    name: 'DxWorkerResolve',
    enforce: 'pre',
    async transform(code, id) {
      if (!/\.(?:ts|tsx|js|jsx|mjs)$/.test(id)) {
        return null;
      }
      if (!code.includes('new URL(') || !code.includes('@dxos/')) {
        return null;
      }
      const matches = Array.from(code.matchAll(NEW_WORKER));
      if (matches.length === 0) {
        return null;
      }
      const nodePath = await import('node:path');
      const nodeFs = await import('node:fs/promises');
      const readPkgSources = async (pkgDir: string): Promise<Record<string, string>> => {
        if (pkgSourceCache.has(pkgDir)) {
          return pkgSourceCache.get(pkgDir)!;
        }
        const out: Record<string, string> = {};
        try {
          const raw = await nodeFs.readFile(nodePath.join(pkgDir, 'package.json'), 'utf8');
          const pkg = JSON.parse(raw) as { name?: string; exports?: unknown };
          const walk = (node: unknown, key: string) => {
            if (typeof node === 'string') {
              if (key.endsWith('.source') && node.startsWith('./')) {
                const subpath = key.split('.').slice(1, -1).join('.') || '.';
                out[subpath] = node.slice(2);
              }
            } else if (node && typeof node === 'object') {
              for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
                walk(v, `${key}.${k}`);
              }
            }
          };
          walk(pkg.exports ?? {}, '');
        } catch {}
        pkgSourceCache.set(pkgDir, out);
        return out;
      };

      let out = code;
      for (const m of matches) {
        const specifier = m[1];
        // Only rewrite self-references (`@dxos/<current-package>/<sub>`); external `@dxos/*`
        // workers are handled by the consuming app's bundler.
        const [, pkgName, ...subParts] = specifier.split('/');
        const subpath = './' + subParts.join('/');
        // Walk up from the source file to find the nearest package.json whose name matches.
        let dir = nodePath.dirname(id);
        let pkgDir: string | null = null;
        while (dir !== nodePath.dirname(dir)) {
          try {
            const pkg = JSON.parse(await nodeFs.readFile(nodePath.join(dir, 'package.json'), 'utf8'));
            if (pkg.name === `@dxos/${pkgName}`) {
              pkgDir = dir;
              break;
            }
          } catch {}
          dir = nodePath.dirname(dir);
        }
        if (!pkgDir) {
          continue;
        }
        const sources = await readPkgSources(pkgDir);
        const srcRel = sources[subpath];
        if (!srcRel) {
          continue;
        }
        const abs = nodePath.join(pkgDir, srcRel);
        out = out.replace(m[0], m[0].replace(specifier, abs));
      }
      return out === code ? null : { code: out, map: null };
    },
  };
};

/**
 * Kicks off `tsc` at build start so declaration emit runs in parallel with the JS bundle.
 * Generates per-file `.d.ts` files in `dist/types/src/`.
 */
export const DxDeclarationsPlugin = (): Plugin => {
  let declarationTask: Promise<void> | undefined;

  return {
    name: 'DxDeclarations',
    apply: 'build',
    buildStart() {
      declarationTask = runDeclarationBuild();
    },
    async closeBundle() {
      await declarationTask;
    },
  };
};

// ---------------------------------------------------------------------------
// Test config surface (mirrors main's vitest.base.config.ts; extended with `jsx`).
// ---------------------------------------------------------------------------

export type ConfigOptions = {
  dirname: string;
  node?: boolean | NodeOptions;
  browser?: string | string[] | (Omit<BrowserOptions, 'browserName'> & { browsers: string[] });
  storybook?: boolean | StorybookOptions;
  workerd?: boolean | WorkerdOptions;
};

export type WorkerdOptions = {
  /** Workers runtime compatibility date. Defaults to a fixed recent date. */
  compatibilityDate?: string;
  /** Workers runtime compatibility flags. Defaults to `['nodejs_compat']`. */
  compatibilityFlags?: string[];
  setupFiles?: string[];
  timeout?: number;
  plugins?: Plugin[];
  /**
   * Extra miniflare configuration merged over the defaults, for a binding the runtime only
   * provides when it is declared — `workerLoaders`, KV, R2. Compatibility date and flags stay
   * under their own options, so passing them here has no effect.
   */
  miniflare?: Record<string, unknown>;
  /**
   * Entry module of the worker under test, which `SELF` dispatches to. It runs in the SAME isolate
   * as the tests, so a test reaches it through ordinary module state — which is what makes `SELF`
   * usable as an outbound target for code the test itself is driving.
   */
  main?: string;
};

export type StorybookOptions = {
  /**
   * Disable per-file module isolation so the (heavy, WASM-backed) module graph — Automerge/SQLite
   * via `@dxos/echo` — is instantiated once and shared across story files rather than re-instantiated
   * per file. Set for packages with many ECHO-importing stories to avoid the cumulative
   * "WebAssembly instance ran out of memory during import" exhaustion in the single headless-chromium context.
   */
  isolate?: boolean;
  /**
   * Per-story timeout override (ms). Vitest's browser-mode default is 15s, which heavy stories
   * (e.g. procedural 3D generation) exceed under CI load.
   */
  timeout?: number;
};

export type NodeOptions = {
  environment?: 'node' | 'jsdom' | 'happy-dom';
  retry?: number;
  timeout?: number;
  setupFiles?: string[];
  plugins?: Plugin[];
  /** Which JSX runtime to wire into the vitest node project. Defaults to `'react'`. */
  jsx?: 'react' | 'solid';
  /** Globs to leave out, such as a nested workspace package that runs its own suite. */
  exclude?: string[];
};

export type BrowserOptions = {
  browserName: string;
  /**
   * Overrides which suites run in the browser. Defaults to every test file, which suits packages
   * whose whole suite is browser-safe; a package with node-only suites (native addons, `node:`
   * APIs) narrows this to the files it actually wants a browser for.
   */
  include?: string[];
  /**
   * Extra deps to pre-bundle, on top of the shared list below. A dep only a worker bundle or a
   * dynamic import pulls in is discovered mid-run, and the re-optimize reloads the page under the
   * running suite — naming it here keeps the run stable.
   */
  optimizeDeps?: string[];
  nodeExternal?: boolean;
  injectGlobals?: boolean;
  plugins?: PluginOption[];
  /** JSX runtime for browser tests. */
  jsx?: 'react' | 'solid';
};

export const createConfig = (options: ConfigOptions): ViteUserConfig => {
  const { dirname, node, browser, storybook, workerd } = options;

  const nodeProject = node ? createNodeProject(typeof node === 'boolean' ? undefined : node) : undefined;
  const storybookProject = storybook
    ? createStorybookProject(dirname, typeof storybook === 'boolean' ? undefined : storybook)
    : undefined;
  const browserProjects = normalizeBrowserOptions(browser).map((browser) => createBrowserProject(browser));
  const workerdProject = workerd ? createWorkerdProject(typeof workerd === 'boolean' ? undefined : workerd) : undefined;

  return {
    test: {
      ...resolveReporterConfig(dirname),
      tags: TEST_TAGS,
      projects: [nodeProject, storybookProject, ...browserProjects, workerdProject].filter(
        (project): project is UserWorkspaceConfig => project !== undefined,
      ),
    },
  };
};

// `VITEST` is set in watch mode too and `VITEST_MODE` is worker-only, so read the run subcommand
// (first positional token, not any `run`-named filter) from argv to detect single-pass mode.
const VITEST_SUBCOMMAND = process.argv.slice(2).find((arg) => !arg.startsWith('-'));
const IS_VITEST_RUN = process.env.VITEST === 'true' && (VITEST_SUBCOMMAND === 'run' || process.argv.includes('--run'));

// The Claude Code cloud sandbox ships a Chromium older than Playwright's pin and proxies egress
// through a gateway that resets Chromium's TLS 1.3 handshake, so browser mode cannot launch without
// these; empty elsewhere, leaving dev and CI untouched.
const SANDBOX_LAUNCH_OPTIONS = process.env.CLAUDE_CODE_REMOTE
  ? {
      launchOptions: {
        executablePath: '/opt/pw-browsers/chromium',
        args: [
          '--no-sandbox',
          `--proxy-server=${process.env.HTTPS_PROXY}`,
          '--proxy-bypass-list=127.0.0.1;localhost',
          '--ssl-version-max=tls1.2',
        ],
      },
    }
  : {};

const throttleCpu: BrowserCommand<[]> = async ({ context, page }) => {
  const rate = Number(process.env.DX_STORYBOOK_CPU_THROTTLE ?? 1);
  if (rate > 1 && context.browser()?.browserType().name() === 'chromium') {
    const session = await context.newCDPSession(page);
    await session.send('Emulation.setCPUThrottlingRate', { rate });
  }
};

const createStorybookProject = (dirname: string, options?: StorybookOptions) =>
  defineProject({
    // Vitest 5 merges the root config into a project by default; these are built to stand alone.
    extends: false,
    test: {
      name: 'storybook',
      // Defaults to per-file isolation; opt out (see `StorybookOptions.isolate`) to share the WASM-backed
      // module graph across story files and avoid cumulative WebAssembly memory exhaustion.
      ...(options?.isolate !== undefined ? { isolate: options.isolate } : {}),
      ...(options?.timeout !== undefined ? { testTimeout: options.timeout } : {}),
      browser: {
        enabled: true,
        headless: true,
        // Pin the browser timezone so `Intl.DateTimeFormat().resolvedOptions().timeZone`
        // does not resolve to `Etc/Unknown` in headless CI containers — react-aria's
        // calendar feeds that value back into `Intl.DateTimeFormat`, which throws.
        provider: playwright({ contextOptions: { timezoneId: 'America/Los_Angeles' }, ...SANDBOX_LAUNCH_OPTIONS }),
        // `DX_STORYBOOK_BROWSER` runs the stories elsewhere, for a story that pins browser-specific behaviour.
        instances: [{ browser: process.env.DX_STORYBOOK_BROWSER || 'chromium' }],
        commands: { throttleCpu },
      },
      setupFiles: [new URL('./tools/storybook-react/.storybook/vitest.setup.ts', import.meta.url).pathname],
    },
    // Vite leaks the file watcher's handles on close, hanging single-pass teardown; disable it in run
    // mode only (watch needs it). The story builder's watcher is disabled the same way in `main.ts`.
    ...(IS_VITEST_RUN ? { server: { watch: null } } : {}),
    resolve: {
      alias: { ...TIKTOKEN_ALIAS },
    },
    // The dev server renders every story under `StrictMode` (`framework.options.strictMode` in
    // `main.ts`), which the React renderer reads from this global; the runner does not inject it, so
    // a defect that only StrictMode's double-invoked effects expose would pass here and fail live.
    define: { FRAMEWORK_OPTIONS: JSON.stringify({ strictMode: true }) },
    optimizeDeps: {
      include: ['react', 'react-dom', 'react/jsx-runtime'],
    },
    plugins: [
      // Redirect `node:*` for source-condition-resolved @dxos/* packages (which use
      // `node:events` etc. directly). Without this vite externalises them and browser
      // tests fail with "Module has been externalized for browser compatibility".
      nodeStdResolvePlugin(),
      dxModuleAttributePlugin(),
      storybookTest({
        configDir: path.join(dirname, '.storybook'),
        // The --ci flag will skip prompts and not open a browser.
        storybookScript: 'storybook dev --ci',
        tags: {
          include: ['test'],
          // `manual` mirrors the vitest tag of the same name (vitest.tags.ts) — storybook tags are
          // not vitest tags, so the opt-in gate has to be repeated here. Stories needing local
          // services or spending real tokens carry it and stay out of a default run.
          exclude: [
            'experimental',
            ...(['1', 'true'].includes(process.env.DX_RUN_MANUAL_TESTS ?? '') ? [] : ['manual']),
          ],
        },
      }),
    ],
  });

const createBrowserProject = ({
  browserName,
  include,
  optimizeDeps = [],
  nodeExternal = false,
  injectGlobals = true,
  plugins = [],
  jsx,
}: BrowserOptions) =>
  defineProject({
    // Vitest 5 merges the root config into a project by default; these are built to stand alone.
    extends: false,
    plugins: [
      nodeStdResolvePlugin(),
      WasmPlugin(),
      // Solid packages running browser tests need vite-plugin-solid here so
      // `*.test.tsx` gets the Solid client transform before the browser harness
      // loads it.
      ...(jsx === 'solid' ? [solid({ include: `${process.cwd()}/src/**/*.{tsx,jsx}` })] : []),
      ...plugins,
      // Resolve `@dxos/*` to their `source` export (src/*.ts) so browser tests exercise source
      // instead of stale `dist/` build artifacts (mirrors the node project).
      PluginImportSource({ include: ['@dxos/**', '#*'] }),
      // `?module-url` imports: tests that hand compiled module URLs to a worker to `import()`.
      ModuleUrlPlugin(),
      // NDJSON log sink: browser realms (page + workers) POST `@dxos/log` entries to the dev-server
      // middleware, which appends them to `<package>/test-browser.log`. Mirrors the node file sink.
      DxosLogPlugin({ logToFile: { enabled: true, filename: BROWSER_LOG_FILE, logFilter: BROWSER_LOG_FILTER } }),
      // Inspect()
    ],
    resolve: {
      alias: { ...TIKTOKEN_ALIAS },
    },
    optimizeDeps: {
      // Deps discovered mid-run trigger a re-optimize + page reload, which destroys the
      // vitest runner state (isolate: false) and fails every remaining test file with
      // "Cannot read properties of undefined (reading 'config')". Pre-bundle the deps
      // that tests pull in lazily (worker bundles / dynamic imports / late test files).
      // Workspace packages are linked, so their deps need the nested `parent > dep` syntax.
      include: [
        'buffer/',
        'chalk',
        'effect/Schema',
        '@dxos/log > @dxos/util > @hazae41/symbol-dispose-polyfill',
        '@dxos/log > @dxos/keys > ulidx',
        '@dxos/log > lodash.defaultsdeep',
        ...optimizeDeps,
      ],
      esbuildOptions: {
        plugins: [
          // TODO(burdon): esbuild version mismatch.
          FixGracefulFsPlugin(),
          // TODO(wittjosiah): Compute nodeStd from package.json
          ...(nodeExternal ? [NodeExternalPlugin({ injectGlobals, nodeStd: true })] : []),
        ],
      },
      // `@anthropic-ai/tokenizer` re-exports `tiktoken/lite` via `require`, but
      // tiktoken's wasm has top-level await which esbuild can't put behind a
      // require(). Skip prebundling for the wasm dep so vite serves it as ESM.
      exclude: ['@dxos/wa-sqlite', 'tiktoken', 'tiktoken/lite'],
    },
    esbuild: {
      target: 'esnext',
    },
    test: {
      name: `browser-${browserName}`,
      env: {
        LOG_CONFIG: 'log-config.yaml',
      },

      include: include ?? [
        '**/src/**/*.test.{ts,tsx}',
        '**/test/**/*.test.{ts,tsx}',
        '!**/src/**/__snapshots__/**',
        '!**/src/**/*.node.test.{ts,tsx}',
        '!**/test/**/*.node.test.{ts,tsx}',
        '!**/src/**/*.workerd.test.{ts,tsx}',
        '!**/test/**/*.workerd.test.{ts,tsx}',
      ],

      testTimeout: isDebug ? DEBUG_TIMEOUT_MS : 5000,
      isolate: false,
      maxWorkers: 1,

      browser: {
        enabled: true,
        screenshotFailures: false,
        headless: !isDebug,
        provider: playwright({ ...SANDBOX_LAUNCH_OPTIONS }),
        instances: [{ browser: browserName }],
        isolate: false,
      },

      setupFiles: [VITEST_BROWSER_LOG_SETUP],
    },
  });

/**
 * The vendored hypercore crypto compiles its wasm at module init, which workerd forbids; each module
 * has a pure-JS fallback that activates when its wasm factory returns null.
 */
const WorkerdHypercoreWasmPlugin = (): Plugin => ({
  name: 'workerd-hypercore-wasm',
  enforce: 'pre',
  transform(code, id) {
    if (!/\/vendor(-|\/)hypercore\/.*\.mjs$/.test(id)) {
      return;
    }
    return code.replaceAll(
      'var compiled = new WebAssembly.Module(bytes);',
      'var compiled; try { compiled = new WebAssembly.Module(bytes); } catch { module.exports = () => null; return; }',
    );
  },
});

// Runs tests inside the Cloudflare Workers runtime (`workerd`) via
// `@cloudflare/vitest-plugin`. Opt-in (like `browser`/`storybook`) — only
// `*.workerd.test.{ts,tsx}` files run here, so packages can exercise the same source
// against the runtime their production Cloudflare functions use. The node/browser
// projects exclude these files so a suite runs in exactly one runtime.
const createWorkerdProject = ({
  compatibilityDate = WORKERD_COMPATIBILITY_DATE,
  compatibilityFlags = WORKERD_COMPATIBILITY_FLAGS,
  setupFiles = [],
  timeout,
  plugins = [],
  miniflare = {},
  main,
}: WorkerdOptions = {}) =>
  defineProject({
    // Vitest 5 merges the root config into a project by default; these are built to stand alone.
    extends: false,
    plugins: [
      ...plugins,
      // Resolve `@dxos/*` to their `source` export (src/*.ts) so tests exercise source
      // instead of stale `dist/` build artifacts (mirrors the node/browser projects).
      PluginImportSource({ include: ['@dxos/**', '#*'] }),
      WorkerdHypercoreWasmPlugin(),
      // Log-meta injection only — no file sink (workerd has no filesystem).
      DxosLogPlugin({ logToFile: false, transform: { enabled: true } }),
      // Configures the vitest pool to execute tests in workerd. `@cloudflare/vitest-plugin`
      // is ESM-only; a static import would make vite's (CJS) config bundler `require()` it and
      // fail for every `vite build`. A dynamic import stays an `import()` the bundler preserves,
      // and vite awaits promise-valued entries in the plugins array.
      import('@cloudflare/vitest-plugin').then(({ cloudflareTest }) =>
        cloudflareTest({
          ...(main !== undefined ? { main } : {}),
          miniflare: {
            // Lets the pool hand a dependency's `.wasm` import to workerd as a compiled module;
            // without a rule vite inlines it as JS glue, which workerd cannot instantiate.
            modulesRules: [{ type: 'CompiledWasm', include: ['**/*.wasm'] }],
            ...miniflare,
            compatibilityDate,
            compatibilityFlags,
          },
        }),
      ),
    ],
    test: {
      name: 'workerd',
      // Off until cloudflare/workers-sdk#16515 lands: with vitest 5's module cache the plugin sends each file's whole
      // warm-module snapshot as one WebSocket message, workerd closes the runner on 1009, and every later file fails.
      fsModuleCache: false,
      // Matches the node project: a cold plugin activation in workerd alone can take several seconds.
      testTimeout: timeout ?? (isDebug ? DEBUG_TIMEOUT_MS : 15_000),
      include: ['**/src/**/*.workerd.test.{ts,tsx}', '**/test/**/*.workerd.test.{ts,tsx}'],
      setupFiles,
    },
  });

const createNodeProject = ({
  environment = 'node',
  retry,
  timeout,
  setupFiles = [],
  plugins = [],
  jsx = 'react',
  exclude = [],
}: NodeOptions = {}) =>
  defineProject({
    // Vitest 5 merges the root config into a project by default; these are built to stand alone.
    extends: false,
    esbuild: {
      target: 'esnext',
    },
    server: {
      fs: {
        allow: [new URL('./vitest', import.meta.url).pathname],
      },
    },
    test: {
      name: 'node',
      environment,
      retry,
      // Default node test timeout. The 5s vitest default is too tight for harness-based tests
      // (e.g. `createComposerTestApp` plugin-activation tests) whose cold-start exceeds 5s under CI
      // load, causing flaky timeouts in a different plugin each run. Per-package `timeout` overrides.
      testTimeout: timeout ?? (isDebug ? DEBUG_TIMEOUT_MS : 15_000),
      // A `beforeEach` that opens a client pays the same cold start; vitest's 10s hook default is tighter than the test's.
      hookTimeout: timeout ?? (isDebug ? DEBUG_TIMEOUT_MS : 15_000),
      include: [
        '**/src/**/*.test.{ts,tsx}',
        '**/test/**/*.test.{ts,tsx}',
        '!**/src/**/__snapshots__/**',
        '!**/src/**/*.browser.test.{ts,tsx}',
        '!**/test/**/*.browser.test.{ts,tsx}',
        '!**/src/**/*.workerd.test.{ts,tsx}',
        '!**/test/**/*.workerd.test.{ts,tsx}',
        ...exclude.map((glob) => `!${glob}`),
      ],
      globalSetup: [VITEST_LOG_GLOBAL_SETUP],
      setupFiles: [
        ...setupFiles,
        new URL('./tools/vitest/setup.ts', import.meta.url).pathname,
        VITEST_LOG_SETUP,
        // Wraps the suite with before/after heap snapshots; only loaded when leak-detecting.
        ...(DEBUG_LEAKS ? [VITEST_LEAK_SETUP] : []),
      ],
      // Env-gated CPU-profile / leak-detect instrumentation. Unset → this block is absent and the
      // node project is unchanged. See DX_PROFILE_TESTS / DX_DEBUG_LEAKS above.
      ...(TEST_INSTRUMENTED
        ? {
            pool: 'forks',
            isolate: false,
            fileParallelism: false,
            maxWorkers: 1,
            execArgv: TEST_INSTRUMENT_EXEC_ARGV,
          }
        : {}),
    },
    // Shows build trace
    // VITE_INSPECT=1 pnpm vitest --ui
    // http://localhost:51204/__inspect/#/
    plugins: [
      ...plugins,
      PluginImportSource({ include: ['@dxos/**', '#*'] }),
      process.env.VITE_INSPECT ? Inspect() : undefined,
      // Log-meta injection only — no dev file sink (vitest is a test runner, not a dev server).
      DxosLogPlugin({ logToFile: false }),
      jsx === 'solid' ? solid({ include: `${process.cwd()}/src/**/*.{tsx,jsx}` }) : react(),
    ],
  });

/** Detect which project filter is active from CLI args to split coverage/results by project type. */
const resolveProjectType = (): string | undefined => {
  const projectArg = process.argv.reduce<string | undefined>((found, arg, idx, argv) => {
    if (found) {
      return found;
    }
    if (arg.startsWith('--project=')) {
      return arg.slice('--project='.length);
    }
    if (arg === '--project') {
      return argv[idx + 1];
    }
    return undefined;
  }, undefined);

  if (projectArg?.startsWith('browser')) {
    return 'browser';
  } else if (projectArg === 'node') {
    return 'node';
  } else if (projectArg === 'storybook') {
    return 'storybook';
  } else if (projectArg === 'workerd') {
    return 'workerd';
  }
  return undefined;
};

const shellQuote = (value: string): string => `"${value.replaceAll('"', '\\"')}"`;

const moonTaskForProjectType = (projectType: string | undefined): string => {
  switch (projectType) {
    case 'browser':
      return 'test-browser';
    case 'storybook':
      return 'test-storybook';
    case 'workerd':
      return 'test-workerd';
    default:
      return 'test';
  }
};

/** Prints `moon run …` commands to rerun each failed test individually. */
const createMoonRerunReporter = (options: { moonProject: string; projectType?: string }): Reporter => ({
  onTestRunEnd(testModules: ReadonlyArray<TestModule>, _errors, reason: TestRunEndReason) {
    if (reason === 'interrupted') {
      return;
    }

    const commands = new Set<string>();
    const moonTask = moonTaskForProjectType(options.projectType);

    for (const testModule of testModules) {
      for (const testCase of testModule.children.allTests('failed')) {
        const vitestProject = testCase.project.name;
        const projectFlag =
          options.projectType === 'browser' && vitestProject !== 'node' ? ` --project=${vitestProject}` : '';
        commands.add(
          `moon run ${options.moonProject}:${moonTask} -- ${testModule.relativeModuleId}${projectFlag} -t ${shellQuote(testCase.name)}`,
        );
      }
    }

    if (commands.size === 0) {
      return;
    }

    console.log('\n\x1b[33mRerun failed tests:\x1b[0m');
    for (const command of commands) {
      console.log(`  ${command}`);
    }
    console.log('');
  },
});

const resolveReporterConfig = (cwd: string): ViteUserConfig['test'] => {
  const packageJson = pkgUp.sync({ cwd });
  if (!packageJson) {
    throw new Error(`package.json not found above ${cwd}`);
  }
  const packageDir = packageJson.split('/').slice(0, -1).join('/');
  const packageDirName = packageDir.split('/').pop();
  if (!packageDirName) {
    throw new Error('packageDirName not found');
  }

  const projectType = resolveProjectType();
  const moonRerunReporter = createMoonRerunReporter({ moonProject: packageDirName, projectType });
  const qaReporter = createQaReporter({
    workspaceRoot,
    packageName: JSON.parse(readFileSync(packageJson, 'utf8')).name ?? packageDirName,
    project: packageDirName,
    projectType,
  });
  const resultsDirectory = join(workspaceRoot, 'test-results', packageDirName, ...(projectType ? [projectType] : []));
  const reportsDirectory = join(workspaceRoot, 'coverage', packageDirName, ...(projectType ? [projectType] : []));
  // The v8 coverage provider imports `node:inspector/promises`, which the workerd runtime does not
  // provide — coverage is unsupported for the workers pool, so never enable it for the workerd project.
  const coverageEnabled = Boolean(process.env.VITEST_COVERAGE) && projectType !== 'workerd';

  if (xmlReport) {
    return {
      passWithNoTests: true,
      reporters: [['junit', { addFileAttribute: true }], 'verbose', moonRerunReporter, qaReporter],
      outputFile: join(resultsDirectory, 'results.xml'),
      coverage: {
        enabled: coverageEnabled,
        reportsDirectory,
      },
    };
  }

  return {
    passWithNoTests: true,
    reporters: ['json', 'default', moonRerunReporter, qaReporter],
    outputFile: join(resultsDirectory, 'results.json'),
    coverage: {
      enabled: coverageEnabled,
      reportsDirectory,
    },
  };
};

const normalizeBrowserOptions = (
  options?: string | string[] | (Omit<BrowserOptions, 'browserName'> & { browsers: string[] }),
): BrowserOptions[] => {
  if (!options) {
    return [];
  }

  if (typeof options === 'string') {
    return [{ browserName: options }];
  }

  if (Array.isArray(options)) {
    return options.map((browser) => ({ browserName: browser }));
  }

  return options.browsers.map((browser) => ({ browserName: browser, ...options }));
};

/**
 * Replaces node built-in modules with their browser equivalents.
 * Only redirects modules that are actually implemented in @dxos/node-std.
 */
function nodeStdResolvePlugin(): Plugin {
  return {
    name: 'node-std',
    resolveId: {
      order: 'pre',
      async handler(source, importer, options) {
        if (source.startsWith('node:')) {
          const moduleName = source.slice('node:'.length);
          if (NODE_STD_MODULES.includes(moduleName)) {
            return this.resolve('@dxos/node-std/' + moduleName, importer, options);
          }
        }

        if (NODE_STD_MODULES.includes(source)) {
          return this.resolve('@dxos/node-std/' + source, importer, options);
        }
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Unified DXOS library config (build + test).
// ---------------------------------------------------------------------------

export type TestOptions = {
  node?: boolean | NodeOptions;
  browser?: string | string[] | (Omit<BrowserOptions, 'browserName'> & { browsers: string[] });
  storybook?: boolean | StorybookOptions;
  workerd?: boolean | WorkerdOptions;
};

export interface DxConfigOptions {
  /** Entry point(s). Default: 'src/index.ts'. */
  entry?: string | Record<string, string>;
  /** JS output dir. Default: 'dist/lib'. */
  outDir?: string;
  /** Skip DxNodeStdPlugin (for node-only packages that don't target browser). Default: false. */
  nodeTarget?: boolean;
  /**
   * Emit `.d.ts` via `tsc` alongside the JS bundle. Default: true. Off for the vendored
   * bundles, which ship hand-written declarations next to their sources and have no
   * TypeScript of their own for `tsc` to read.
   */
  declarations?: boolean;
  /** JSX runtime for `.tsx`/`.jsx` source files. */
  jsx?: 'react' | 'solid';
  /**
   * React JSX transform. Defaults to `'automatic'` (emits `react/jsx-runtime` imports). Use
   * `'classic'` (`React.createElement`) for code that runs against a React the bundler externalizes
   * to a global — notably Storybook manager addons, whose manager bundle runs on Storybook's own
   * React 18 while automatic-runtime code would inline this repo's React 19 jsx-runtime and crash
   * (`recentlyCreatedOwnerStacks`). Only meaningful when `jsx === 'react'`.
   */
  jsxRuntime?: 'automatic' | 'classic';
  /**
   * Emit raw-asset imports (`?url` / `?raw` / `?inline`) as separate files instead of
   * base64-inlining them into the JS bundle. Matches esbuild's `file` loader. Required
   * for packages that import large binary assets (e.g. plugin-zen's `.m4a` soundscapes).
   */
  assetsAsFiles?: boolean;
  /**
   * Third-party packages to inline into the bundle rather than leave external. For deps that
   * ship CJS, WASM, or node-only builds a consumer's bundler cannot resolve on its own.
   * Matches the package and any of its subpaths.
   */
  bundle?: string[];
  /** Import aliases, applied before resolution (e.g. `{ '@effect/wa-sqlite': '@dxos/wa-sqlite' }`). */
  alias?: Record<string, string>;
  /**
   * `package.json` fields to try when resolving a dependency, highest priority first. For deps
   * whose ESM entry is broken or node-only — the vendored bundles pick the browser build.
   */
  mainFields?: string[];
  /**
   * Prepend `import '@dxos/node-std/globals'` to every entry, installing `Buffer`/`process`/
   * `global` on `globalThis` as a side effect. For packages whose deps read those globals
   * without importing them.
   */
  injectGlobals?: boolean;
  /**
   * Rewrite free references to `global` / `Buffer` / `process` into imports from
   * `@dxos/node-std/inject-globals`. Module-scoped, unlike `injectGlobals`, so it works in
   * bundles that must not touch `globalThis`.
   */
  importGlobals?: boolean;
  /** Vitest configuration; omit for build-only packages. */
  test?: TestOptions;
}

const buildTestConfig = (
  dirname: string,
  options: TestOptions,
  outerJsx?: 'react' | 'solid',
): ViteUserConfig['test'] => {
  const { node, browser, storybook, workerd } = options;
  // Outer `defineConfig({ jsx })` propagates into the node test project so a Solid
  // package's tests get the Solid client transform without each per-package
  // vite.config.ts having to wire `test.node.jsx` itself.
  const nodeOptions =
    typeof node === 'boolean' ? (outerJsx ? { jsx: outerJsx } : undefined) : { jsx: outerJsx, ...node };
  const nodeProject = node ? createNodeProject(nodeOptions) : undefined;
  const storybookProject = storybook
    ? createStorybookProject(dirname, typeof storybook === 'boolean' ? undefined : storybook)
    : undefined;
  // Vitest projects do not inherit the root plugins, and the browser loads `dx.config.ts` as authored.
  const browserProjects = normalizeBrowserOptions(browser).map((b) =>
    createBrowserProject({ jsx: outerJsx, ...b, plugins: [...(b.plugins ?? []), dxModuleAttributePlugin()] }),
  );
  const workerdProject = workerd ? createWorkerdProject(typeof workerd === 'boolean' ? undefined : workerd) : undefined;

  return {
    ...resolveReporterConfig(dirname),
    tags: TEST_TAGS,
    // Never set `dangerouslyIgnoreUnhandledErrors`: suppressing unhandled rejections hides real
    // teardown failures — surface and fix them at the source. See the `code-style` skill.
    projects: [nodeProject, storybookProject, ...browserProjects, workerdProject].filter(
      (project): project is UserWorkspaceConfig => project !== undefined,
    ),
  };
};

/**
 * Build entries for every per-condition subpath the package declares in `imports`.
 *
 * Derived from the manifest rather than listed by hand: a hand-maintained entry list drifts
 * silently and leaves the manifest pointing at a bundle the build never produced — which is a
 * hard ERR_MODULE_NOT_FOUND for consumers and, worse, reads as a passing structure trace because
 * the subpath cannot be resolved at all. A declared condition whose source is missing is an error
 * for the same reason.
 *
 * Both halves come from the same entry: the `source` condition names what to compile, and the
 * built target names what to call it, so the two cannot disagree. This covers `#capabilities`
 * (written by `dx-plugin gen`) and any hand-written conditional subpath alike.
 */
const conditionalSubpathEntries = (cwd: string): Record<string, string> => {
  const pkgPath = join(cwd, 'package.json');
  if (!existsSync(pkgPath)) {
    return {};
  }
  const imports = JSON.parse(readFileSync(pkgPath, 'utf8'))?.imports;
  if (typeof imports !== 'object' || imports === null) {
    return {};
  }

  const entries: Record<string, string> = {};
  for (const [subpath, entry] of Object.entries<any>(imports)) {
    const source = entry?.source;
    if (typeof source !== 'object' || source === null) {
      continue;
    }
    for (const [condition, sourceTarget] of Object.entries<any>(source)) {
      const builtTarget = entry?.[condition];
      if (typeof sourceTarget !== 'string' || typeof builtTarget !== 'string') {
        continue;
      }
      if (!existsSync(join(cwd, sourceTarget))) {
        throw new Error(
          `package.json declares the '${condition}' condition for ${subpath} but ${sourceTarget} is missing${
            subpath === '#capabilities' ? ' — run `pnpm exec dx-plugin gen`' : ''
          } in ${cwd}.`,
        );
      }
      // Named after the built target so the manifest's own filename is what the build emits.
      entries[path.posix.basename(builtTarget).replace(/\.mjs$/, '')] = sourceTarget;
    }
  }
  return entries;
};

/**
 * Build entries for every `package.json` export or import whose source is `dx.config.ts`, named after
 * the built target: a `Plugin.config` plugin declares its modules there, so the build adds that one
 * entry and {@link dxConfigPlugin} emits each module body from it. Its runtime conditions get entries holding only
 * that runtime's modules, for consumers that bundle the config statically (edge's operation-service, the CLI).
 */
const DX_CONFIG_ENVIRONMENTS = ['workerd', 'node', 'tauri', 'browser'] as const;

const dxConfigEntries = (cwd: string): Record<string, string> => {
  const pkgPath = join(cwd, 'package.json');
  if (!existsSync(join(cwd, 'dx.config.ts')) || !existsSync(pkgPath)) {
    return {};
  }
  const { exports, imports } = JSON.parse(readFileSync(pkgPath, 'utf8'));
  const entries: Record<string, string> = {};
  const entryName = (built: string) => path.posix.basename(built).replace(/\.mjs$/, '');
  for (const target of [...Object.values<any>(exports ?? {}), ...Object.values<any>(imports ?? {})]) {
    if (target?.source !== './dx.config.ts') {
      continue;
    }
    const built = target.import ?? target.default;
    if (typeof built === 'string') {
      entries[entryName(built)] = 'dx.config.ts';
    }
    // A runtime condition gets an entry holding only that runtime's modules (see `pluginConfigPlugin`).
    for (const env of DX_CONFIG_ENVIRONMENTS) {
      if (typeof target[env] === 'string') {
        entries[entryName(target[env])] = `dx.config.ts?dx-env=${env}`;
      }
    }
  }
  return entries;
};

/** The workspace's `@dxos/app-framework/vite-plugin` (built), or `undefined` before its first build. */
const APP_FRAMEWORK_DIR = join(workspaceRoot, 'packages/sdk/app-framework');
const loadAppFrameworkVitePlugin = async () => {
  const target = JSON.parse(readFileSync(join(APP_FRAMEWORK_DIR, 'package.json'), 'utf8')).exports?.['./vite-plugin']
    ?.import;
  const file = typeof target === 'string' ? join(APP_FRAMEWORK_DIR, target) : undefined;
  return file && existsSync(file) ? import(pathToFileURL(file).href) : undefined;
};

/**
 * Strips the module-body import attribute from `dx.config.ts`, which browsers reject. Added to every
 * browser-hosted test project, since any of them may load a plugin's config as authored. Loads
 * app-framework only on the first config it meets: packages built before app-framework's own
 * dependencies cannot import it, and never load a config.
 */
const dxModuleAttributePlugin = (): Plugin => {
  let vitePlugin: ReturnType<typeof loadAppFrameworkVitePlugin> | undefined;
  return {
    name: 'module-url-attribute',
    async transform(code, id) {
      if (!/\/dx\.config\.ts$/.test(id.split('?')[0])) {
        return null;
      }
      vitePlugin ??= loadAppFrameworkVitePlugin();
      const loaded = await vitePlugin;
      if (!loaded) {
        throw new Error(`Build @dxos/app-framework to serve ${id}.`);
      }
      return loaded.stripModuleBodyAttributes(code, this.parse(code));
    },
  };
};

/**
 * `pluginConfigPlugin` (build only, so tests keep importing the authored config) and
 * {@link dxModuleAttributePlugin}.
 */
const dxConfigPlugin = async (cwd: string): Promise<Plugin[]> => {
  const vitePlugin = await loadAppFrameworkVitePlugin();
  if (!vitePlugin) {
    throw new Error(`A Plugin.config package needs @dxos/app-framework built to build ${cwd}.`);
  }
  return [vitePlugin.pluginConfigPlugin({ apply: 'build' }), vitePlugin.moduleBodyAttributePlugin()];
};

/**
 * Single entry point for a DXOS library package's `vite.config.ts`.
 *
 * - Library JS → `dist/lib/<entry>.mjs` (rolldown, all non-relative imports external).
 * - Types → `dist/types/src/**\/*.d.ts` (tsc, started in `buildStart`).
 * - Tests → vitest projects (`node` / `browser` / `storybook`) wired in when `test` is set.
 */
export const defineConfig = (options: DxConfigOptions = {}): UserConfig => {
  const {
    entry = 'src/index.ts',
    outDir = 'dist/lib',
    nodeTarget = false,
    declarations = true,
    jsx,
    jsxRuntime,
    assetsAsFiles = false,
    bundle = [],
    alias,
    mainFields,
    injectGlobals = false,
    importGlobals = false,
    test,
  } = options;
  // `id === name` catches the package root, `id.startsWith(name + '/')` its subpaths — a bare
  // prefix test would also swallow unrelated neighbours (`buffer` matching `buffer-alloc`).
  const isBundled = (id: string) => bundle.some((name) => id === name || id.startsWith(`${name}/`));
  const aliasKeys = Object.keys(alias ?? {});
  const isAliased = (id: string) => aliasKeys.some((name) => id === name || id.startsWith(`${name}/`));
  // Solid: ssr-aware client transform.
  const jsxPlugin: Plugin[] =
    jsx === 'react'
      ? [react(jsxRuntime ? { jsxRuntime } : undefined)]
      : jsx === 'solid'
        ? [solid({ include: `${process.cwd()}/src/**/*.{tsx,jsx}` })]
        : [];
  // Per-condition subpaths are added to whatever the package declares, so a package gaining its
  // first condition needs no edit here.
  const barrelEntries = { ...conditionalSubpathEntries(process.cwd()), ...dxConfigEntries(process.cwd()) };
  const hasDxConfigEntry = Object.values(barrelEntries).some((entry) => entry.startsWith('dx.config.ts'));
  // Derived first so an explicitly configured entry always wins.
  const resolvedEntry =
    Object.keys(barrelEntries).length > 0
      ? { ...barrelEntries, ...(typeof entry === 'string' ? { index: entry } : entry) }
      : entry;
  return viteDefineConfig({
    // Worker output config. Library packages that use `new Worker(new URL('#x',
    // import.meta.url))` rely on vite's worker bundler to lift the referenced source
    // into a separate worker chunk. The default worker config doesn't run our
    // DxNodeStdPlugin / DxRawAssetsPlugin / vite-plugin-wasm, so workers that pull
    // in @dxos/* or WASM deps (notably @dxos/client's automerge-backed coordinator)
    // fall over with `[UNLOADABLE_DEPENDENCY]`. Re-use the same plugin set.
    worker: {
      format: 'es',
      plugins: () => [
        ...(alias ? [DxAliasPlugin(alias, isBundled)] : []),
        DxWorkerResolvePlugin(),
        ...(!nodeTarget ? [DxNodeStdPlugin(isBundled)] : []),
        ...(assetsAsFiles ? [DxRawAssetsPlugin()] : []),
        WasmPlugin(),
        DxosLogPlugin({ logToFile: false, transform: { enabled: true } }),
      ],
    },
    build: {
      lib: {
        entry: resolvedEntry,
        // ESM only. A package that also needs CJS gets its own config rather than a `formats`
        // option here: the two formats have to disagree about `chunkFileNames` (and often about
        // a transform, as `@dxos/ui-theme/plugin` does for `import.meta.dirname`), which one
        // shared output object cannot express.
        formats: ['es'],
        fileName: (_, name) => `${name}.mjs`,
      },
      outDir,
      sourcemap: true,
      minify: false,
      // When the package imports `?url` / `?raw` / `?inline` assets, force every asset
      // to be emitted as a separate file rather than base64-inlined into the bundle
      // (vite's default in library mode is to inline below ~4 KB, but rolldown's chunker
      // also lifts larger assets into a shared JS chunk — plugin-zen's 50 MB of .m4a
      // ended up in a single 64 MB chunk before this).
      ...(assetsAsFiles ? { assetsInlineLimit: 0 } : {}),
      rollupOptions: {
        // All non-relative, non-absolute imports are external — this covers @dxos/*,
        // effect, react, solid-js, and everything else automatically. Two carve-outs:
        //
        // - `node:*` flows through DxNodeStdPlugin's resolveId so it can remap to
        //   `@dxos/node-std/*`. Treating it as external here would skip plugins and
        //   leave bare `node:fs` in the output, breaking downstream esbuild consumers.
        // - `@oxc-project/runtime/*` provides decorator/JSX/regenerator helpers that
        //   rolldown injects when lowering `@decorator` / `async` / `for-await`. The
        //   helpers aren't declared deps so we bundle them inline.
        external: (id) => {
          // An aliased specifier must reach `DxAliasPlugin`'s `resolveId` to be renamed — rollup
          // consults this predicate on the raw specifier first and, on `true`, externalizes it
          // under that name without ever calling a plugin.
          if (id.startsWith('node:') || isBundled(id) || isAliased(id)) {
            return false;
          }
          return (
            !id.startsWith('@oxc-project/runtime') && !id.startsWith('.') && !id.startsWith('/') && !id.startsWith('\0')
          );
        },
        output: {
          ...(injectGlobals ? { banner: "import '@dxos/node-std/globals';" } : {}),
          chunkFileNames: 'chunk-[name].mjs',
          // Keep emitted assets adjacent to the entry chunks so consumers' bundlers
          // can resolve them via the same relative path the JS already references.
          assetFileNames: 'assets/[name]-[hash][extname]',
        },
      },
    },
    ...(mainFields ? { resolve: { mainFields } } : {}),
    plugins: [
      ...(alias ? [DxAliasPlugin(alias, isBundled)] : []),
      DxWorkerResolvePlugin(),
      ...(!nodeTarget ? [DxNodeStdPlugin(isBundled)] : []),
      ...(assetsAsFiles ? [DxRawAssetsPlugin()] : []),
      ...jsxPlugin,
      // `enforce: 'post'` so the rewrite sees transpiled output: the JSX/TS transforms above can
      // introduce `process.env` references of their own, and inject must run after them.
      ...(importGlobals
        ? [{ ...inject({ modules: NODE_STD_GLOBALS, sourceMap: true }), enforce: 'post' as const }]
        : []),
      DxosLogPlugin({ logToFile: false, transform: { enabled: true } }),
      // After the log transform so it sees the final emitted chunk.
      ...(bundle.length > 0 ? [DxHoistRequirePlugin()] : []),
      ...(declarations ? [DxDeclarationsPlugin()] : []),
      ...(hasDxConfigEntry ? [dxConfigPlugin(process.cwd())] : []),
    ],
    ...(test ? { test: buildTestConfig(process.cwd(), test, jsx) } : {}),
  });
};
