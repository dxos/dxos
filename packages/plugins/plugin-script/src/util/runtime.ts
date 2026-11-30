//
// Copyright 2026 DXOS.org
//

// No imports: `scripts/build-runtime.mjs` and `scripts/upload-runtime.mjs` load this file with Node's type stripping.

/**
 * Public URL of the `script-vendored-packages` R2 bucket the deploy bundler fetches a script's imports from.
 */
export const SCRIPT_RUNTIME_BUCKET_URL = 'https://pub-5745ae82e450484aa28f75fc6a175935.r2.dev/';

/**
 * Composer environments (`DX_ENVIRONMENT`) that publish their own runtime prefix, uploaded by the deploy that ships
 * that environment's Composer, so a script bundles the same package versions as the app that deploys it.
 */
export const SCRIPT_RUNTIME_ENVIRONMENTS = ['dev', 'preview', 'staging', 'production'] as const;

/**
 * The runtime prefix URL for a Composer environment, given the raw `DX_ENVIRONMENT` config value; a local or unnamed
 * build uses `dev`, and so does `testflight`, whose app is built by the dev deploy that publishes `dev`.
 */
export const getScriptRuntimeUrl = (environment: unknown): string => {
  const prefix = SCRIPT_RUNTIME_ENVIRONMENTS.find((candidate) => candidate === environment) ?? 'dev';
  return new URL(`${prefix}/`, SCRIPT_RUNTIME_BUCKET_URL).href;
};

/**
 * Module specifiers a deployed script may import.
 * A package name vendors every subpath it exports; a subpath vendors that entry alone, which keeps a plugin's UI
 * out of the runtime.
 */
export const SCRIPT_RUNTIME_PACKAGES = [
  // Effect-TS.
  'effect',

  // Data formats.
  'jsonata',
  'yaml',
  'fast-xml-parser',
  'papaparse',

  // Text, markup and dates.
  'turndown',
  'linkedom',
  'date-fns',

  // Domain-specific.
  '@automerge/automerge',
  'chess.js',

  // DXOS SDK; the bundler's entrypoint imports `@dxos/compute-runtime` and `@dxos/functions-runtime-cloudflare`.
  '@dxos/ai',
  '@dxos/assistant',
  '@dxos/compute',
  '@dxos/compute-runtime',
  '@dxos/echo',
  '@dxos/echo-client',
  '@dxos/echo-doc',
  '@dxos/functions-runtime-cloudflare',
  '@dxos/keys',
  '@dxos/log',
  '@dxos/schema',
  '@dxos/types',
  '@dxos/util',

  // Plugin schema modules the templates import.
  '@dxos/app-toolkit/AppAnnotation',
  '@dxos/plugin-chess/Chess',
  '@dxos/plugin-game/Game',
  '@dxos/plugin-game/GameUtil',
  '@dxos/plugin-markdown/Markdown',
] as const;
