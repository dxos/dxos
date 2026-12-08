//
// Copyright 2026 DXOS.org
//

import { splitSpecifier } from './specifier.ts';

/**
 * Module specifiers a deployed script may import, built into the script runtime EDGE serves.
 * A package name vendors every subpath it exports; a subpath vendors that entry alone, which keeps a plugin's UI
 * out of the runtime. edge-compute declares none of these packages, since several are plugins that depend on it; the
 * package that builds the runtime declares them, checked by {@link getMissingScriptRuntimeDependencies}.
 *
 * Adding a package breaks EDGE's next dxos catalog bump until compute-service declares it too (its
 * `dependencies.test.ts` fails), so pair a new entry with that change in dxos/edge.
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
  '@dxos/echo-memory',
  '@dxos/functions-runtime-cloudflare',
  '@dxos/keys',
  '@dxos/log',
  '@dxos/pipeline',
  '@dxos/pipeline-email',
  '@dxos/pipeline-support',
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

/** The packages {@link SCRIPT_RUNTIME_PACKAGES} resolves from, each once. */
export const getScriptRuntimePackageNames = (): string[] => [
  ...new Set(SCRIPT_RUNTIME_PACKAGES.map((specifier) => splitSpecifier(specifier).name)),
];

/** The fields of a `package.json` that make a package resolvable from its directory. */
export type PackageDependencies = {
  dependencies?: Readonly<Record<string, string>>;
  devDependencies?: Readonly<Record<string, string>>;
};

/** Runtime packages that `packageJson` does not declare, so `buildScriptRuntime` from its directory would fail. */
export const getMissingScriptRuntimeDependencies = ({ dependencies, devDependencies }: PackageDependencies): string[] =>
  getScriptRuntimePackageNames().filter((name) => !dependencies?.[name] && !devDependencies?.[name]);
