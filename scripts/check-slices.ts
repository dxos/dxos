#!/usr/bin/env bun

//
// Copyright 2026 DXOS.org
//

//
// Checks workspace dependencies in every package.json against the slices in .config/slices.yml. Each package names its
// slice in the `slice` field of its package.json; `--list` prints the members of every slice.
//
// Violations that predate the check are listed in .config/dependency-baseline.json. A new violation fails, and so
// does a listed one that no longer exists, so the baseline can only shrink. Run with `--update` to drop fixed entries;
// `--update --allow-new` also records new ones.
//

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const SLICES_FILE = '.config/slices.yml';
const BASELINE_FILE = '.config/dependency-baseline.json';

type DependencyField = 'dependencies' | 'devDependencies' | 'peerDependencies' | 'optionalDependencies';

type Manifest = { name?: string; slice?: string } & Partial<Record<DependencyField, Record<string, string>>>;

type Config = {
  universal: string[];
  devDependsOn: string[];
  slices: Record<string, { description: string; dependsOn: string[] }>;
};

/** Dependency names by package name. */
type Violations = Record<string, string[]>;

type Section = 'dependencies' | 'devDependencies' | 'imports';

const SECTIONS: Section[] = ['dependencies', 'devDependencies', 'imports'];
const PRODUCTION_FIELDS: DependencyField[] = ['dependencies', 'peerDependencies', 'optionalDependencies'];

/** Manifests that belong to test fixtures, build output and templates rather than to workspace packages. */
const IGNORED =
  /(^|\/)(node_modules|dist|build|out)\/|(^|\/)(__fixtures__|fixtures)\/[^/]+\/|^packages\/sdk\/examples\/src\/template\//;
const PACKAGE_FILES = [
  '{packages,tools,vendor}/**/package.json',
  'docs/package.json',
  '.agents/skills/composer-forensics/scripts/package.json',
].map((pattern) => new Bun.Glob(pattern));

const update = process.argv.includes('--update');
const allowNew = process.argv.includes('--allow-new');

const config: Config = Bun.YAML.parse(readFileSync(SLICES_FILE, 'utf8'));
const baseline: Record<Section, Violations> = JSON.parse(readFileSync(BASELINE_FILE, 'utf8'));

const readPackages = () => {
  // Untracked files too, so a new package is checked before it is committed.
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '*package.json'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
    .split('\n')
    .filter((file) => PACKAGE_FILES.some((glob) => glob.match(file)) && !IGNORED.test(file) && existsSync(file));
  const packages = new Map<string, { file: string; manifest: Manifest }>();
  for (const file of files) {
    const manifest: Manifest = JSON.parse(readFileSync(file, 'utf8'));
    // A nameless manifest only sets options such as `type` for its directory.
    if (manifest.name) {
      packages.set(manifest.name, { file, manifest });
    }
  }
  return packages;
};

const packages = readPackages();
const errors: string[] = [];

/** Slice names in dependency order. */
const order = Object.keys(config.slices);
const sliceOf = new Map<string, string>();

for (const [slice, { dependsOn }] of Object.entries(config.slices)) {
  for (const dependency of dependsOn) {
    if (!order.includes(dependency) || order.indexOf(dependency) >= order.indexOf(slice)) {
      errors.push(`${SLICES_FILE}: slice '${slice}' may depend only on slices above it, not '${dependency}'.`);
    }
  }
}
for (const slice of [...config.universal, ...config.devDependsOn]) {
  if (!order.includes(slice)) {
    errors.push(`${SLICES_FILE}: unknown slice '${slice}'.`);
  }
}
for (const [name, { file, manifest }] of packages) {
  if (manifest.slice !== undefined && order.includes(manifest.slice)) {
    sliceOf.set(name, manifest.slice);
  } else {
    errors.push(
      manifest.slice === undefined
        ? `${file}: '${name}' has no "slice". Set it to the lowest slice in ${SLICES_FILE} that allows its dependencies.`
        : `${file}: '${manifest.slice}' is not a slice in ${SLICES_FILE}.`,
    );
  }
}

if (process.argv.includes('--list') && errors.length === 0) {
  for (const slice of order) {
    const members = [...sliceOf].filter(([, value]) => value === slice).map(([name]) => name);
    console.log([slice, ...members.sort().map((name) => `  ${name}`)].join('\n'));
  }
  process.exit(0);
}

const isAllowed = (from: string, to: string, dev: boolean) =>
  from === to ||
  config.slices[from].dependsOn.includes(to) ||
  (config.universal.includes(to) && !config.universal.includes(from)) ||
  (dev && config.devDependsOn.includes(to));

const findViolations = (fields: DependencyField[], dev: boolean): Violations => {
  const violations: Violations = {};
  for (const [name, { manifest }] of [...packages].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const from = sliceOf.get(name);
    if (from === undefined) {
      continue;
    }
    const dependencies = new Set(fields.flatMap((field) => Object.keys(manifest[field] ?? {})));
    const broken = [...dependencies]
      .filter((dependency) => {
        const to = sliceOf.get(dependency);
        return to !== undefined && !isAllowed(from, to, dev);
      })
      .sort();
    if (broken.length > 0) {
      violations[name] = broken;
    }
  }
  return violations;
};

const isUsedInSource = (file: string, dependency: string) => {
  try {
    execFileSync('git', ['grep', '-qE', `['"]${dependency}['"/?]`, '--', path.dirname(file), `:!${file}`]);
    return true;
  } catch {
    return false;
  }
};

/** Import exceptions are applied by the `declared-dependencies` lint rule, which cannot tell that one went stale. */
const findImportExceptions = (): Violations => {
  const live: Violations = {};
  for (const [name, dependencies] of Object.entries(baseline.imports)) {
    const entry = packages.get(name);
    if (!entry) {
      continue;
    }
    const { file, manifest } = entry;
    const kept = dependencies.filter(
      (dependency) =>
        !PRODUCTION_FIELDS.some((field) => manifest[field]?.[dependency] !== undefined) &&
        isUsedInSource(file, dependency),
    );
    if (kept.length > 0) {
      live[name] = kept;
    }
  }
  return live;
};

const current: Record<Section, Violations> = {
  dependencies: findViolations(PRODUCTION_FIELDS, false),
  devDependencies: findViolations(['devDependencies'], true),
  imports: findImportExceptions(),
};

const pairs = (record: Violations): [string, string][] =>
  Object.entries(record).flatMap(([name, dependencies]) =>
    dependencies.map((dependency): [string, string] => [name, dependency]),
  );

const next: Record<Section, Violations> = { dependencies: {}, devDependencies: {}, imports: {} };
for (const section of SECTIONS) {
  const record = current[section];
  const known = new Set(pairs(baseline[section]).map(String));
  const found = new Set(pairs(record).map(String));
  for (const [name, dependency] of pairs(record)) {
    const isNew = !known.has(String([name, dependency]));
    if (isNew && !(update && allowNew)) {
      const from = sliceOf.get(name);
      const to = sliceOf.get(dependency);
      errors.push(
        `${packages.get(name)?.file}: '${dependency}' (${to}) is not allowed in ${section} of a '${from}' package.`,
      );
    } else {
      (next[section][name] ??= []).push(dependency);
    }
  }
  if (!update) {
    for (const [name, dependency] of pairs(baseline[section])) {
      if (!found.has(String([name, dependency]))) {
        errors.push(
          `${BASELINE_FILE}: '${name}' -> '${dependency}' in ${section} is fixed. Run check-slices --update.`,
        );
      }
    }
  }
}

if (update) {
  writeFileSync(BASELINE_FILE, `${JSON.stringify(next, null, 2)}\n`);
  execFileSync('pnpm', ['exec', 'oxfmt', BASELINE_FILE]);
}

if (errors.length > 0) {
  console.error('ERROR: Package dependencies do not match the slices.');
  console.error(`The allowed relationships are in ${SLICES_FILE}.`);
  console.error('');
  for (const error of errors) {
    console.error(`  ${error}`);
  }
  process.exit(1);
}

const count = (record: Violations) => pairs(record).length;
console.log(
  `OK: ${sliceOf.size} packages in ${order.length} slices ` +
    `(baseline: ${count(next.dependencies)} production, ${count(next.devDependencies)} dev, ${count(next.imports)} imports).`,
);
