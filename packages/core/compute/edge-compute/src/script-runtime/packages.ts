//
// Copyright 2026 DXOS.org
//

/**
 * Module specifiers a deployed script may import, built into the script runtime EDGE serves.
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
