#!/usr/bin/env node

//
// Checks workspace dependencies in every package.json against the slices in .config/slices.yml. Each package names its
// slice in the `slice` field of its package.json; `--list` prints the members of every slice.
//
// Violations that predate the check are listed in .config/dependency-baseline.json. A new violation fails, and so
// does a listed one that no longer exists, so the baseline can only shrink. Run with `--update` to drop fixed entries;
// `--update --allow-new` also records new ones.
//

import { globby } from 'globby';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';

const SLICES_FILE = '.config/slices.yml';
const BASELINE_FILE = '.config/dependency-baseline.json';
const PRODUCTION_FIELDS = ['dependencies', 'peerDependencies', 'optionalDependencies'];

const update = process.argv.includes('--update');
const allowNew = process.argv.includes('--allow-new');

const config = parse(readFileSync(SLICES_FILE, 'utf8'));
const baseline = JSON.parse(readFileSync(BASELINE_FILE, 'utf8'));

const readPackages = async () => {
  const files = await globby(
    [
      '{packages,tools,vendor}/**/package.json',
      'docs/package.json',
      '.agents/skills/composer-forensics/scripts/package.json',
    ],
    {
      ignore: [
        '**/node_modules/**',
        '**/{__fixtures__,fixtures}/*/**',
        '**/{dist,build,out}/**',
        'packages/sdk/examples/src/template/**',
      ],
    },
  );
  const packages = new Map();
  for (const file of files) {
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    // A nameless manifest only sets options such as `type` for its directory.
    if (manifest.name) {
      packages.set(manifest.name, { file, manifest });
    }
  }
  return packages;
};

const packages = await readPackages();
const errors = [];

/** Slice names in dependency order. */
const order = Object.keys(config.slices);
const sliceOf = new Map();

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
  if (order.includes(manifest.slice)) {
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

const isAllowed = (from, to, dev) =>
  from === to ||
  config.slices[from].dependsOn.includes(to) ||
  (config.universal.includes(to) && !config.universal.includes(from)) ||
  (dev && config.devDependsOn.includes(to));

const findViolations = (fields, dev) => {
  const violations = {};
  for (const name of [...sliceOf.keys()].sort()) {
    const { manifest } = packages.get(name);
    const dependencies = new Set(fields.flatMap((field) => Object.keys(manifest[field] ?? {})));
    const broken = [...dependencies]
      .filter((dependency) => sliceOf.has(dependency))
      .filter((dependency) => !isAllowed(sliceOf.get(name), sliceOf.get(dependency), dev))
      .sort();
    if (broken.length > 0) {
      violations[name] = broken;
    }
  }
  return violations;
};

const isUsedInSource = (name, dependency) => {
  const { file } = packages.get(name);
  try {
    execFileSync('git', ['grep', '-qE', `['"]${dependency}['"/?]`, '--', path.dirname(file), `:!${file}`]);
    return true;
  } catch {
    return false;
  }
};

/** Import exceptions are applied by the `declared-dependencies` lint rule, which cannot tell that one went stale. */
const findImportExceptions = () => {
  const live = {};
  for (const [name, dependencies] of Object.entries(baseline.imports)) {
    const manifest = packages.get(name)?.manifest;
    const kept = dependencies.filter(
      (dependency) =>
        manifest &&
        !PRODUCTION_FIELDS.some((field) => manifest[field]?.[dependency] !== undefined) &&
        isUsedInSource(name, dependency),
    );
    if (kept.length > 0) {
      live[name] = kept;
    }
  }
  return live;
};

const current = {
  dependencies: findViolations(PRODUCTION_FIELDS, false),
  devDependencies: findViolations(['devDependencies'], true),
  imports: findImportExceptions(),
};

const pairs = (record) =>
  Object.entries(record).flatMap(([name, dependencies]) => dependencies.map((dependency) => [name, dependency]));

const next = {};
for (const [section, record] of Object.entries(current)) {
  const known = new Set(pairs(baseline[section]).map(String));
  const found = new Set(pairs(record).map(String));
  next[section] = {};
  for (const [name, dependency] of pairs(record)) {
    const isNew = !known.has(String([name, dependency]));
    if (isNew && !(update && allowNew)) {
      const from = sliceOf.get(name);
      const to = sliceOf.get(dependency);
      errors.push(
        `${packages.get(name).file}: '${dependency}' (${to}) is not allowed in ${section} of a '${from}' package.`,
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

const count = (record) => pairs(record).length;
console.log(
  `OK: ${sliceOf.size} packages in ${order.length} slices ` +
    `(baseline: ${count(next.dependencies)} production, ${count(next.devDependencies)} dev, ${count(next.imports)} imports).`,
);
