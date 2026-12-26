//
// Copyright 2026 DXOS.org
//

import type { KnipConfig } from 'knip';
import { globSync, readFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';

/**
 * Collect the in-repo targets of an `exports`/`imports` entry, preferring the `source`
 * condition: every other condition points into `dist`, which only exists after a build.
 */
const sourceTargets = (target: unknown): string[] => {
  if (typeof target === 'string') {
    // Anything outside `dist` is checked in — that includes root-level compat shims a package
    // publishes alongside `src` (`./module-stub.mjs`, `./testing.js`).
    return target.startsWith('./') && !target.startsWith('./dist/') ? [target] : [];
  }
  if (!target || typeof target !== 'object') {
    return [];
  }
  const conditions = target as Record<string, unknown>;
  const scope = 'source' in conditions ? conditions.source : conditions;
  return typeof scope === 'string' ? sourceTargets(scope) : Object.values(scope as object).flatMap(sourceTargets);
};

const MODULE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;

/** Collect every build-output path an `exports`/`imports` entry points at. */
const distTargets = (target: unknown): string[] => {
  if (typeof target === 'string') {
    return target.startsWith('./dist/') ? [target] : [];
  }
  if (!target || typeof target !== 'object') {
    return [];
  }
  return Object.values(target as object).flatMap(distTargets);
};

/**
 * The entry points a package publishes. Packages that predate the `source` condition point straight
 * at `dist`, so map those back through the layout the build mirrors — without it the real entry is
 * never registered and every file in the package reads as unused.
 */
const entryTargets = (target: unknown): string[] => {
  const source = sourceTargets(target).filter((path) => MODULE.test(path));
  if (source.length) {
    return source.flatMap((path) => (path.endsWith('.d.ts') ? [path, path.replace(/\.d\.ts$/, '.{js,ts}')] : [path]));
  }
  return distTargets(target).flatMap((path) => {
    const match = /^\.\/dist\/(?:lib\/|types\/)?(?:src\/)?(.+?)\.(?:d\.ts|[cm]?jsx?)$/.exec(path);
    return match ? [`src/${match[1]}.{ts,tsx,mts,js,mjs}`] : [];
  });
};

/** Reachable from tooling rather than from a package entry point, so knip needs them spelled out. */
const AUXILIARY_ENTRY = [
  // `tst` is tstyche: a type-level test, run by the `test-types` task, imported by nothing.
  'src/**/*.{test,spec,tst}.{ts,tsx}',
  // Solid and Lit storybooks use their own suffix so the react storybook does not pick them up.
  'src/**/*.{stories,solid-stories,lit-stories}.{ts,tsx}',
  'src/**/*.eval.{ts,tsx}',
  // `.js` too: a testing helper can be a plain script a package runs by path (`node
  // ./src/testing/build.js`), which nothing imports.
  'src/testing/**/*.{ts,tsx,js,mjs,cjs}',
  'src/playwright/**/*.{ts,tsx}',
  // The desktop app's end-to-end tests; `.js` for the script injected into its webview by path.
  'src/tauri/**/*.{ts,tsx,js}',
  'src/vitest-setup.{ts,tsx}',
  // Spawned as their own process, so nothing imports them.
  'src/**/*-subprocess.{ts,tsx}',
  // Loaded via `new Worker(new URL('./x-worker.ts', import.meta.url))`, which knip does not follow.
  'src/**/*-worker.{ts,tsx}',
  // Audio worklets, loaded via `audioWorklet.addModule(new URL('./x-processor.js', import.meta.url))`.
  'src/**/*-processor.js',
  // Function bodies the runtime bundles by path rather than importing.
  'src/functions/**/*.{ts,tsx}',
  // Ambient declarations and module augmentations: TypeScript picks these up from `include`, so
  // nothing ever imports them. Scoped to checked-in locations — a bare `**` would pull the
  // generated `dist/types` tree into the analysis.
  '*.d.ts',
  'src/**/*.d.ts',
  '.storybook/*.d.ts',
  '*.config.{ts,mts,cts,js,mjs,cjs}',
  // Deliberately blank, kept so editor tooling resolves the Tailwind config.
  'tailwind.{ts,js}',
  '.storybook/*.{ts,tsx,mts,mjs}',
  'bin/*.{ts,mts,js,mjs}',
  'src/bin/*.{ts,mts,js,mjs}',
  // Alias targets wired up in the storybook config, never imported by name.
  '.storybook/mocks/**',
  // Stand-in package trees the introspection tests read from disk.
  'src/**/__fixtures__/**',
  'scripts/**/*.{ts,mts,js,mjs}',
];

const PROJECT = [
  'src/**/*.{ts,tsx,js,jsx,mjs,cjs}',
  '*.{ts,mts,cts,js,mjs,cjs}',
  '.storybook/**/*.{ts,tsx,mts,mjs}',
  'bin/**/*.{ts,mts,js,mjs}',
  'scripts/**/*.{ts,mts,js,mjs}',
];

/**
 * Dependencies a workspace's build config names as bare strings rather than importing — Vite's
 * `optimizeDeps.include` and `dedupe` lists are the bulk of them. Dropping these would silently
 * regress bundling, so treat a string literal in a config file as a use.
 */
const configuredDependencies = (dir: string, names: string[]): string[] => {
  const sources = globSync([
    `${dir}/*.config.{ts,mts,cts,js,mjs,cjs}`,
    `${dir}/.storybook/*.{ts,mts,mjs}`,
    // A list too long to inline lives beside the config it feeds (composer-app's generated
    // `optimizeDeps.include`), and the names in it are load-bearing all the same.
    `${dir}/src/vite/*.{ts,mts}`,
    // Ambient `declare module` shims: knip skips declaration files, so an `import ... from 'pkg'`
    // inside one is invisible to it even though the types would not resolve without the package.
    `${dir}/src/**/*.d.ts`,
    // Bundling smoke tests name the packages they exercise as string literals rather than
    // importing them.
    `${dir}/src/**/*.test.{ts,tsx}`,
    // Stylesheets `@import` font and preset packages that no TypeScript file ever mentions, and
    // shaders pull theirs in through a glslify `#pragma`.
    `${dir}/src/**/*.css`,
    `${dir}/src/**/*.{glsl,frag,vert}`,
  ]).map((file) => readFileSync(file, 'utf8'));
  if (!sources.length) {
    return [];
  }
  // A CSS `@import` names a file inside the package, so match the subpath form as well. Fontsource
  // packages are additionally referenced only by the family they provide (`@fontsource/poiret-one`
  // supplies `'Poiret One'`), which no import statement mentions.
  const family = (name: string) => name.replace(/^@fontsource(-variable)?\//, '').replace(/-/g, ' ');
  const used = names.filter((name) =>
    sources.some(
      (source) =>
        source.includes(`'${name}'`) ||
        source.includes(`'${name}/`) ||
        (name.startsWith('@fontsource') && new RegExp(family(name), 'i').test(source)),
    ),
  );
  // Knip credits an `@types/x` package only when `x` itself is imported, which a config or shim
  // reference does not count as.
  return [...used, ...used.map((name) => `@types/${name.replace('@', '').replace('/', '__')}`)].filter((name) =>
    names.includes(name),
  );
};

/**
 * Files a build config points at by path rather than importing — vite `resolve.alias` replacements
 * are the common case. The alias target is a real module that would otherwise read as unreferenced.
 */
const configuredEntry = (dir: string): string[] => {
  const sources = globSync(`${dir}/*.config.{ts,mts,cts,js,mjs,cjs}`).map((file) => readFileSync(file, 'utf8'));
  const referenced = sources.flatMap((source) => [...source.matchAll(/'([\w./-]+\.(?:mjs|cjs|jsx?|tsx?))'/g)]);
  return [...new Set(referenced.map(([, path]) => path.replace(/^\.\//, '')))].filter(
    (path) => !path.startsWith('.') && globSync(`${dir}/${path}`).length > 0,
  );
};

/**
 * Files the package resolves by name at runtime rather than importing — `ThemePlugin` reads its
 * injected dark-mode script this way. Deleting one breaks the build only when a bundler runs.
 */
const pathResolvedEntry = (dir: string): string[] => {
  const targets = new Set<string>();
  for (const file of globSync(`${dir}/src/**/*.{ts,tsx}`)) {
    for (const [, name] of readFileSync(file, 'utf8').matchAll(/resolve\([^)]*?['"]([\w.-]+\.[a-z]+)['"]\)/g)) {
      for (const match of globSync(`${dir}/src/**/${name}`)) {
        targets.add(relative(dir, match));
      }
    }
  }
  return [...targets];
};

/**
 * Modules pulled in lazily as `() => import('./handler')`. Operation handler sets register their
 * implementations this way, and knip does not follow a dynamic import in that position.
 */
const lazyImportedEntry = (dir: string): string[] => {
  const targets = new Set<string>();
  for (const file of globSync(`${dir}/src/**/*.{ts,tsx}`)) {
    for (const [, specifier] of readFileSync(file, 'utf8').matchAll(/\bimport\('(\.[^']+)'\)/g)) {
      targets.add(`${relative(dir, join(dirname(file), specifier))}.{ts,tsx}`);
    }
  }
  return [...targets];
};

/**
 * Read a workspace's `vite.config.ts`. A library build declares its entry points and the packages
 * inlined into it there, and neither is visible in the import graph. (These used to be
 * `--entryPoint=` / `--bundlePackage=` arguments on the moon build task.)
 */
const viteConfig = (dir: string): string =>
  globSync(`${dir}/vite.config.ts`).map((file) => readFileSync(file, 'utf8'))[0] ?? '';

/**
 * The balanced `{...}` or quoted string that follows `<key>:`, or '' when the key is absent.
 * Scanning the whole config instead would sweep in paths that are not entry points — an app's
 * `src/main.tsx`, a CRX's `src/background.ts` — and silently mark them reachable for knip.
 */
const configProperty = (source: string, key: string): string => {
  const start = source.search(new RegExp(`\\b${key}\\s*:`));
  if (start === -1) {
    return '';
  }
  const rest = source.slice(source.indexOf(':', start) + 1).trimStart();
  if (!rest.startsWith('{') && !rest.startsWith('[')) {
    // A plain `entry: 'src/index.ts'`.
    return rest.slice(0, rest.indexOf(',') + 1 || rest.indexOf('\n'));
  }
  const open = rest[0];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  for (let index = 0; index < rest.length; index++) {
    if (rest[index] === open) {
      depth++;
    } else if (rest[index] === close && --depth === 0) {
      return rest.slice(0, index + 1);
    }
  }
  return '';
};

/** Source paths named as `defineConfig({ entry })` values. */
const viteEntryPoints = (dir: string): string[] => [
  ...new Set(
    [...configProperty(viteConfig(dir), 'entry').matchAll(/'(src\/[\w./-]+\.(?:tsx?|jsx?|mjs|cjs|css))'/g)].map(
      ([, path]) => path,
    ),
  ),
];

/** Package names listed in `defineConfig({ bundle })`. */
const viteBundledPackages = (dir: string): string[] =>
  [...configProperty(viteConfig(dir), 'bundle').matchAll(/'([^']+)'/g)].map(([, name]) => name);

/**
 * Dependencies a moon task runs as a command rather than imports. The command is the package's
 * `bin` name, which routinely differs from the package name (`lezer-generator` ships in
 * `@lezer/generator`), so resolve each candidate's `bin` entries to match it.
 */
/**
 * Files a moon task names directly — an esbuild `--alias` target or a script its command runs.
 * Neither is reachable through an import.
 */
const moonReferencedEntry = (dir: string): string[] => {
  const tasks = globSync(`${dir}/moon.yml`).map((file) => readFileSync(file, 'utf8'))[0] ?? '';
  const paths = [...tasks.matchAll(/([\w./-]+\.(?:mjs|cjs|jsx?|tsx?))/g)].map(([, path]) => path.replace(/^\.\//, ''));
  return [...new Set(paths)].filter((path) => globSync(`${dir}/${path}`).length > 0);
};

const moonInvokedDependencies = (dir: string, names: string[]): string[] => {
  const tasks = globSync(`${dir}/moon.yml`).map((file) => readFileSync(file, 'utf8'))[0];
  if (!tasks) {
    return [];
  }
  return names.filter((name) => {
    if (tasks.includes(name)) {
      return true;
    }
    const manifest = globSync(`${dir}/node_modules/${name}/package.json`)[0];
    if (!manifest) {
      return false;
    }
    const { bin } = JSON.parse(readFileSync(manifest, 'utf8'));
    const commands = typeof bin === 'string' ? [basename(name)] : Object.keys(bin ?? {});
    return commands.some((command) => new RegExp(`\\b${command}\\b`).test(tasks));
  });
};

/**
 * Dependencies declared only to satisfy another dependency's peer requirement — `zone.js` backs
 * OpenTelemetry's web auto-instrumentation. Nothing imports them, but dropping one breaks install.
 */
const peerSatisfyingDependencies = (dir: string, names: string[]): string[] => {
  const required = new Set(
    names.flatMap((name) => {
      const manifest = globSync(`${dir}/node_modules/${name}/package.json`)[0];
      return manifest ? Object.keys(JSON.parse(readFileSync(manifest, 'utf8')).peerDependencies ?? {}) : [];
    }),
  );
  return names.filter((name) => required.has(name));
};

/**
 * Dependencies a package only ever imports a type from. `--strict` does not credit a type-only
 * import, on the reasoning that nothing needs the package at runtime — but the emitted `.d.ts`
 * still references it, so a consumer's typecheck resolves it and it belongs in `dependencies`.
 * Scoped to names the package actually type-imports, so one it never mentions is still reported.
 */
const typeOnlyDependencies = (dir: string, names: string[]): string[] => {
  // Only production files decide this: a story importing the package for a value says nothing about
  // whether the published code needs it at runtime.
  const sources = globSync(`${dir}/src/**/*.{ts,tsx}`)
    .filter((file) => !/\.(?:stories|solid-stories|lit-stories|test|spec|eval)\.[tj]sx?$/.test(file))
    .filter((file) => !file.includes('/testing/') && !file.includes('/stories/'))
    .map((file) => readFileSync(file, 'utf8'));
  return names.filter((name) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const clauses = sources.flatMap((source) =>
      [...source.matchAll(new RegExp(`import ([^;]*?) from '${escaped}(?:/[^']*)?'`, 'g'))].map(([, clause]) => clause),
    );
    return clauses.length > 0 && clauses.every(isTypeOnlyClause);
  });
};

/** `type X`, `type { X }`, or `{ type X, type Y }`: an import that names only types, in either form. */
const isTypeOnlyClause = (clause: string): boolean => {
  const trimmed = clause.trim();
  if (trimmed.startsWith('type ')) {
    return true;
  }
  const named = /^\{([^}]*)\}$/.exec(trimmed);
  const specifiers =
    named?.[1]
      .split(',')
      .map((specifier) => specifier.trim())
      .filter(Boolean) ?? [];
  return specifiers.length > 0 && specifiers.every((specifier) => specifier.startsWith('type '));
};

/**
 * A `bundle` entry is inlined into the workspace's own build, so the bundler resolves that
 * package's requires against this workspace. Its dependencies therefore have to be declared here
 * too, even though nothing in the workspace imports them.
 */
const bundledDependencies = (dir: string): string[] =>
  viteBundledPackages(dir).flatMap((name) => {
    const manifest = globSync(`${dir}/node_modules/${name}/package.json`)[0];
    return [name, ...(manifest ? Object.keys(JSON.parse(readFileSync(manifest, 'utf8')).dependencies ?? {}) : [])];
  });

const DX_PLUGIN_GEN_INPUT = 'src/capabilities/index.{ts,tsx}';

/**
 * Files the shared root configs reach into a workspace for by path — the vitest browser log setup
 * is loaded this way. Nothing in the owning workspace imports them.
 */
const ROOT_REFERENCED = globSync(['*.config.{ts,mts}', 'vitest/**/*.{ts,mjs}']).flatMap((file) => {
  const source = readFileSync(file, 'utf8');
  return [...source.matchAll(/'\.\/((?:packages|tools|vendor)\/[\w./-]+\.(?:mjs|cjs|jsx?|tsx?))'/g)].map(
    ([, path]) => path,
  );
});

/**
 * The root's own dependencies are deliberately not audited. They are consumed by moon task commands
 * and the shared vitest/vite bases rather than by the handful of files knip attributes to the root
 * workspace, so nearly all of them read as unused; removing them breaks `pnpm install` on peer
 * resolution. Auditing them needs a pass of its own. The workspace itself still has to be analysed —
 * it is what supplies `vitest` and friends to every other package — so this ignores the
 * dependencies rather than the workspace. Drop this to see the root backlog.
 */
const rootManifest = JSON.parse(readFileSync('package.json', 'utf8'));

/**
 * Every workspace package's public entry points, mapped to source. Knip resolves a cross-package
 * import through the published conditions, and for a type-only import that is `types` — which
 * points into `dist/types`. That exists after a build and not on a clean checkout, so without this
 * the same command reports different results locally and in CI.
 */
const WORKSPACE_PATHS: Record<string, string[]> = {};
for (const manifest of globSync(['packages/**/package.json', 'tools/**/package.json', 'vendor/**/package.json'], {
  exclude: (path) => path.includes('node_modules'),
})) {
  const dir = dirname(manifest);
  const { name, exports = {} } = JSON.parse(readFileSync(manifest, 'utf8'));
  if (!name) {
    continue;
  }
  for (const [subpath, target] of Object.entries(exports)) {
    const [source] = sourceTargets(target).filter((path) => MODULE.test(path));
    if (source) {
      WORKSPACE_PATHS[join(name, subpath).replace(/\/$/, '')] = [join(dir, source.replace(/^\.\//, ''))];
    }
  }
}

/**
 * Packages that a dependency imports from its own shipped files without declaring them anywhere.
 * The bundler resolves those against the workspace that declares the dependency, so it has to carry
 * them even though no source file in the repo imports them. `reveal.js` ships a markdown plugin
 * that imports `marked` and declares no dependencies at all, so unlike `--bundlePackage` this
 * cannot be read off a manifest — only an app bundle surfaces it.
 */
/**
 * Dependencies knip's traversal does not credit. It stops short of a file whose only route to an
 * entry point is indirect — a barrel's `export *`, or a dynamic `import()` whose specifier carries
 * an explicit `.ts`/`.tsx` extension (as `rewriteRelativeImportExtensions` requires) — so a package
 * whose single use of a dependency sits behind one reads as unused even though the symbol is called
 * at runtime and the build resolves it. Verified per entry by adding a direct import at the package
 * entry, which clears the finding.
 */
const TRAVERSAL_MISSED: Record<string, string[]> = {
  // `functions/edge-function.ts` calls `SchemaAST.getPropertySignatures`, and reaches the entry only
  // as `src/index.ts` -> `./functions` -> `./edge-function`.
  'packages/core/compute/compute-hyperformula': ['@dxos/effect'],
  // `debug/plugin.ts` reaches `Debug.tsx` only via `Capability.lazyModule(..., () => import('./Debug.tsx'))` —
  // an extensioned dynamic import, which knip's traversal does not follow.
  'packages/sdk/app-toolkit': ['@dxos/react-ui-syntax-highlighter'],
  // `src/open.ts` is reached only from the `drawing` bin (`src/bin/cli.ts`), which the production pass
  // does not count as an entry, and keeping it out of `src/index.ts` keeps `node:child_process` out of browsers.
  'packages/devtools/drawing': ['@dxos/errors'],
  // `src/node/read-command.ts` is reached only from `bin/qa.ts`, which the production pass does not count as an entry.
  'packages/common/qa': ['@dxos/errors'],
};

/**
 * Resolved from the workspace store by a checked-in developer script rather than declared, so a
 * package is not made to install a heavy native dependency for a generator that runs only when its
 * checked-in output changes.
 */
const SCRIPT_STORE_RESOLVED: Record<string, string[]> = {
  // `scripts/generate-icon.mjs` rasterises the DXOS mark with sharp when the brand asset changes.
  'packages/core/compute/mcp-server': ['sharp'],
  // `scripts/{generate,judge}-walkthrough.ts` call the model to run the walkthrough evals by hand.
  // Neither ships with the package nor runs in CI, and the SDK is already in the workspace store.
  'packages/plugins/plugin-github': ['@anthropic-ai/sdk'],
};

/**
 * Dependencies whose types reach the emitted `.d.ts` from a path knip reads as dev-only. A class in
 * `src/testing/` that extends one still publishes its base type, and TypeScript refuses to name a
 * devDependency in a declaration file -- it emits `any`, which strips the class's constructor and
 * statics from every file that then consumes the declaration, including others in the same package.
 */
const DECLARED_IN_TYPES: Record<string, string[]> = {
  // `src/testing/errors.ts` declares `SqliteTestError`; `opfs-in-worker-test-worker.ts` is compiled
  // by the package build and constructs it, so the base type has to survive declaration emit.
  'packages/common/sql-sqlite': ['@dxos/errors'],
};

/**
 * Dependencies a package uses at runtime, but only from its published `./testing` entry. The
 * production pass does not traverse `src/testing/`, so the import is invisible there even though the
 * subpath ships and a consumer resolves the package when it imports the helper. The runtime sibling
 * of `DECLARED_IN_TYPES`, which covers the same path reaching declaration emit instead.
 */
const TESTING_ENTRY_ONLY: Record<string, string[]> = {
  // `src/testing/decorators/withRegistry.tsx` builds the storybook atom registry with
  // `AtomEx.makeRegistry` and provides it through `@effect/atom-react`'s context.
  'packages/ui/react-ui': ['@dxos/effect', '@effect/atom-react'],
  // `src/testing/preview.tsx` fills its preview cards with `random` text.
  'packages/ui/react-ui-editor': ['@dxos/random'],
  // `src/testing/sample-graph.ts` builds `createSampleGraph` from `random` data.
  'packages/ui/react-ui-explorer': ['@dxos/random'],
};

/**
 * Dependencies a package imports only from a worker file (`*-worker.ts`), which knip reaches as a
 * non-production entry, so the production pass reads them as unused although the bundled worker ships.
 */
const WORKER_ONLY: Record<string, string[]> = {
  // `src/client/opfs-worker.ts` runs the OPFS SQLite worker the app opens its database through.
  'packages/apps/echo-sqlite-demo': ['@dxos/sql-sqlite'],
};

const BUNDLER_RESOLVED: Record<string, string[]> = {
  // The app's import map is built from its direct dependencies, and plugins loaded by URL import
  // these bare; nothing in the app imports them, but without the declaration they have no entry.
  'packages/apps/composer-app': [
    '@dxos/app-graph',
    '@dxos/echo',
    '@dxos/echo-doc',
    '@dxos/echo-react',
    '@dxos/graph',
    '@dxos/react-ui-attention',
    '@dxos/react-ui-geo',
    'decode-named-character-reference',
  ],
  // edge-compute generates a function entrypoint containing
  // `await import('@dxos/functions-runtime-cloudflare')` and gives esbuild a `resolveDir` of its
  // own source directory, so the import resolves from here rather than from any importing file.
  'packages/core/compute/edge-compute': ['@dxos/functions-runtime-cloudflare'],
  // The builder vendors the host by its installed path (`node_modules/@dxos/plugin-host-cloudflare`), never importing it.
  'packages/core/compute/plugin-builder': ['@dxos/plugin-host-cloudflare'],
  // The fixture plugin `build-remote-plugin` builds lives under `__fixtures__`, which knip does not scan.
  'packages/e2e/composer-e2e': ['@dxos/compute'],
  // `index.html` links these by path rather than importing them, so no module graph reaches them —
  // and unstyled, `#spaces` becomes a full-flow block over the todo list that swallows every click.
  'packages/apps/todomvc': ['todomvc-app-css', 'todomvc-common'],
  // Astro's default image service is emitted into `docs/dist/.prerender/` and `import('sharp')`s
  // from there, so the package has to resolve from `docs/node_modules` — astro's own optional
  // dependency is not reachable from the emitted chunk.
  'docs': [
    'sharp',
    // Declared so `docs:typedoc`'s `^:typedoc` builds the API reference `collect-typedoc.sh` copies.
    '@dxos/app-framework',
    '@dxos/halo-react',
    // Read through `node_modules/@dxos/brand` paths for its fonts and logos, never imported.
    '@dxos/brand',
    // A peer of `expressive-code-twoslash`, which `ec.config.mjs` loads outside knip's graph.
    'twoslash',
    // Shared packages in the inspector page's import map, found by path in `docs/node_modules`, never imported.
    '@dxos/client-protocol',
    '@dxos/crypto',
    '@dxos/debug',
    '@dxos/display-name',
    '@dxos/echo-protocol',
    '@dxos/echo-query',
    '@dxos/errors',
    '@dxos/invariant',
    '@dxos/operation',
    '@dxos/random',
    '@dxos/react-hooks',
    '@dxos/react-ui-menu',
    '@dxos/timeframe',
    '@dxos/tracing',
    '@dxos/ui',
    '@dxos/ui-types',
    '@dxos/util',
    '@dxos/web-context',
    '@dxos/web-context-react',
    'decode-named-character-reference',
  ],
  // `@opentui/core` reaches its native library through a dynamic import interpolating
  // `process.platform`/`process.arch`, which bun folds into a constant per `--compile` target, so
  // cross-compiling the CLI resolves all five at bundle time. pnpm installs them for the host
  // platform only, hence the explicit declarations.
  'packages/devtools/cli': [
    '@opentui/core-darwin-arm64',
    '@opentui/core-darwin-x64',
    '@opentui/core-linux-arm64',
    '@opentui/core-linux-x64',
    '@opentui/core-win32-x64',
    // `dx registry publish` runs the builder's `check-bundle` in a subprocess and points a plugin's build at the host's
    // entry, both by path.
    '@dxos/plugin-builder',
    '@dxos/plugin-host-cloudflare',
  ],
};

const workspaces: KnipConfig['workspaces'] = {
  '.': {
    entry: ['*.{ts,mts}', 'scripts/**/*.{ts,mjs}', 'vitest/**/*.{ts,mjs}'],
    project: ['*.{ts,mts}', 'scripts/**/*.{ts,mjs}', 'vitest/**/*.{ts,mjs}'],
    ignoreDependencies: Object.keys({ ...rootManifest.dependencies, ...rootManifest.devDependencies }),
  },
};

for (const manifest of globSync(
  ['packages/**/package.json', 'tools/**/package.json', 'vendor/**/package.json', 'docs/package.json'],
  { exclude: (path) => path.includes('node_modules') },
)) {
  const dir = dirname(manifest);
  const {
    exports = {},
    imports = {},
    files = [],
    browser = {},
    dependencies = {},
    devDependencies = {},
    peerDependencies = {},
  } = JSON.parse(readFileSync(manifest, 'utf8'));

  // Self-referencing subpath imports (`#meta`, `#plugin`) are otherwise unresolvable: knip follows
  // the published conditions, which point at unbuilt `dist`, and then treats the importer as dead.
  const paths: Record<string, string[]> = {};
  for (const [specifier, target] of Object.entries(imports)) {
    const targets = sourceTargets(target);
    if (targets.length) {
      paths[specifier] = targets;
    }
  }

  // Libraries are reachable from their declared entry points, which is what makes unreferenced
  // files (and the dependencies only they import) detectable. Apps declare none — their entry is an
  // `index.html` knip cannot see — so treat their whole source tree as reachable instead.
  const declared = [...new Set([...Object.values(exports), ...Object.values(imports)].flatMap(entryTargets))];

  // `files` ships legacy CJS compat shims (`testing.js`) that no `exports` condition names, but
  // consumers still resolve them by path.
  const published = (files as string[]).filter((path) => MODULE.test(path));

  // The `browser` field swaps a node module for a browser one at bundle time; the replacement is
  // never imported by name.
  const substitutes = Object.values(browser as Record<string, string>).filter((path) => MODULE.test(path));

  // An `index.html` is the real entry for an app, and knip cannot see through it, so nothing in the
  // package looks reachable even when its manifest also declares library exports.
  const isApp = globSync(`${dir}/index.html`).length > 0;

  // What the package itself declares as its entry points. Only these decide whether the whole-source
  // fallback applies — a supplemental reference must never make a package look fully mapped.
  const entry = [...declared, ...published, ...substitutes, ...viteEntryPoints(dir)];

  // Reached by path from a build config rather than declared, so they extend the entry set without
  // standing in for it.
  const supplemental = [
    ...configuredEntry(dir),
    ...lazyImportedEntry(dir),
    ...pathResolvedEntry(dir),
    ...moonReferencedEntry(dir),
    ...ROOT_REFERENCED.filter((path) => path.startsWith(`${dir}/`)).map((path) => path.slice(dir.length + 1)),
    DX_PLUGIN_GEN_INPUT,
  ];

  workspaces[dir] = {
    entry: [
      ...(entry.length && !isApp ? entry : ['src/**/*.{ts,tsx,js,jsx,mjs,cjs}', '*.{ts,tsx,js,jsx,mjs,cjs}']).map(
        (p) => `${p}!`,
      ),
      ...supplemental.map((p) => `${p}!`),
      ...AUXILIARY_ENTRY,
      // Run by path with `vitest bench`, imported by nothing. Only where entries are declared: without
      // them the whole-source glob above already reaches benches as production code.
      ...(entry.length && !isApp ? ['src/**/*.bench.{ts,tsx}'] : []),
    ],
    project: PROJECT.map((path) => `${path}!`),
    paths: { ...WORKSPACE_PATHS, ...paths },
    ignoreDependencies: [
      ...configuredDependencies(dir, Object.keys({ ...dependencies, ...devDependencies })),
      ...moonInvokedDependencies(dir, Object.keys({ ...dependencies, ...devDependencies })),
      ...peerSatisfyingDependencies(dir, Object.keys({ ...dependencies, ...devDependencies })),
      ...typeOnlyDependencies(dir, Object.keys({ ...dependencies, ...peerDependencies })),
      ...bundledDependencies(dir),
      ...(DECLARED_IN_TYPES[dir] ?? []),
      ...(TESTING_ENTRY_ONLY[dir] ?? []),
      ...(WORKER_ONLY[dir] ?? []),
      ...(BUNDLER_RESOLVED[dir] ?? []),
      ...(TRAVERSAL_MISSED[dir] ?? []),
      ...(SCRIPT_STORE_RESOLVED[dir] ?? []),
    ],
  };
}

const config: KnipConfig = {
  workspaces,
  // A project's `parked/` holds spike files kept for reference outside any package — they import
  // paths that exist only where they came from. Only those: `.agents/` also holds a real workspace
  // (`skills/composer-forensics/scripts`), which stays covered.
  // Knip 6 always follows workspace imports into their built `dist/types`, which only re-exports what
  // the checked-in sources already declare.
  // `typings` holds ambient `declare module` files for untyped packages; the modules they name are the
  // declarations' subjects, not imports. The eslint-rule fixtures are inputs, not workspace code.
  ignore: [
    '.agents/projects/*/parked/**',
    '**/dist/**',
    'packages/common/typings/src/**',
    'packages/common/eslint-plugin-rules/src/__fixtures__/**',
  ],
  // The issue types this repo gates on. Unused exports and types are deliberately excluded: barrel
  // files re-export far more than any one consumer uses, so they are noise here.
  include: ['files', 'dependencies', 'devDependencies', 'unlisted', 'binaries', 'unresolved'],
  // Knip's exit code only counts issue types marked `error`; unused files default to a warning, so
  // without this the CI gate reports regressions and still passes.
  rules: {
    files: 'error',
    // Referencing an optional peer is legitimate use, not an unused-code signal.
    optionalPeerDependencies: 'off',
    dependencies: 'error',
    devDependencies: 'error',
    unlisted: 'error',
    binaries: 'error',
    unresolved: 'error',
  },
  ignoreBinaries: [
    // System tools, not npm packages.
    'jq',
    'sips',
    'printf',
    // 1Password CLI, installed on the machines that run the credential scripts.
    'op',
    // Invoked in CI from the runner image rather than from the workspace.
    'nx',
    // Provided by the tauri toolchain a tagged task pulls in.
    'tauri',
    // Repo-local: a workspace tool and a checked-in script, neither an installed binary.
    'beast',
    'scripts/changed',
    // Tailwind v4 ships its CLI as a separate `@tailwindcss/cli` package; the `tailwind-check`
    // script predates that split and is not wired into any task.
    'tailwindcss',
    // Provided by @storybook/test-runner, which the storybook harness installs on demand.
    'test-storybook',
    // Shipped by @dxos/app-framework, a dependency of every plugin the `composer-plugin` tag
    // applies to; the tag file that invokes it lives at the root, which declares no such dep.
    'dx-plugin',
    // moon's built-in no-op command (`.moon/tasks/source-hash.yml`), not a binary.
    'noop',
    // Host tools that dev and diagnostic scripts spawn directly; none is an npm package.
    'age',
    'age-keygen',
    'ffmpeg',
    'footprint',
    'java',
    'lsappinfo',
    'notifyutil',
    'openssl',
    'rg',
    'sample',
    'sqlite3',
    'vmmap',
    'xsel',
  ],
  ignoreDependencies: [
    //
    '@dxos/node-std',
    '@bufbuild/buf',
    '@bufbuild/protoc-gen-es',
    // Virtual module the ui-theme vite plugin resolves at build time, not a package.
    '@dxos-theme',
    // Supplied by the editor at runtime to extensions, never installed.
    'vscode',
    // `cloudflare:test` and `cloudflare:workers` are virtual modules the Workers runtime provides;
    // knip reads the scheme as a package name.
    'cloudflare',
    // `dxos:` is a virtual scheme the function runtime resolves for user scripts; the script
    // templates that import it are shipped as text, not compiled.
    'dxos',
    // `dxn:` specifiers in script examples name an operation or type the script runtime binds via
    // `with { type: 'dx-operation' | 'dx-type' }`; they are not packages.
    'dxn',
    // Stand-in packages the introspection fixtures resolve among themselves.
    /^@fixture\//,
    // Required as a peer by a transitive `@effect/cluster`, so pnpm demands the workspace declare
    // it even though nothing imports it and no direct dependency names it.
    '@effect/workflow',
  ],
  // `require.resolve`d at runtime from the emitted bundle, so the path is relative to `dist` rather
  // than to the source file knip reads it from.
  ignoreUnresolved: [
    /^\.\.\/\.\.\/polyfills\//,
    // A moon/vite-node task name in a package script, not a module.
    /^watch$/,
    // Bundler resource queries (`?raw`, `?url`, `?worker`) are not part of the module path.
    /\?[a-z]+$/,
    // The model's program in a `WorkerdSandbox` isolate, which the sandbox writes beside `workerd/main.mjs` at runtime.
    /^\.\/program\.mjs$/,
    // Run by `bun` with `cwd` set to plugin-sandbox, so the path is relative to that package.
    /^\.\/scripts\/build-sidecar\.ts$/,
  ],
  // These plugins execute the config files they discover, and those import workspace packages
  // through `exports` conditions that only resolve after a build. The config files are covered
  // as ordinary entry points above, so their imports are still counted.
  storybook: false,
  vite: false,
  vitest: false,
};

export default config;
