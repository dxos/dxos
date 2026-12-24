//
// Copyright 2026 DXOS.org
//

import fs from 'node:fs';
import { isBuiltin } from 'node:module';
import path from 'node:path';

const PRODUCTION_FIELDS = ['dependencies', 'peerDependencies', 'optionalDependencies'];
const ALL_FIELDS = [...PRODUCTION_FIELDS, 'devDependencies'];

const DEFAULT_DEV_FILES = [
  /[.-](test|tst|spec|bench|eval|stories|e2e|conf|config)\.[^/]+$/,
  /\/(testing|tests?|stories|storybook|e2e|evals|playwright|__[^/]+__)\//,
  /\/(testing|([^/]+-)?test-(utils|layer)|vitest[^/]*)\.[^/]+$/,
];

const files = new Map();

const readJson = (file) => {
  if (!files.has(file)) {
    files.set(file, fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null);
  }
  return files.get(file);
};

/** Finds the manifest that governs a file, and the workspace root manifest above it. */
const findManifests = (filename) => {
  let owner = null;
  for (let dir = path.dirname(filename); dir !== path.dirname(dir); dir = path.dirname(dir)) {
    const manifest = readJson(path.join(dir, 'package.json'));
    // A nameless manifest only sets options such as `type` for its directory.
    if (manifest?.name && !owner) {
      owner = { dir, manifest };
    }
    if (fs.existsSync(path.join(dir, 'pnpm-workspace.yaml'))) {
      return { owner, root: { dir, manifest } };
    }
  }
  return { owner, root: null };
};

/** Package name of a bare specifier, or null when the specifier does not name a package. */
const packageName = (source) => {
  if (/^[./#~]/.test(source) || source.includes(':') || source === 'bun' || isBuiltin(source)) {
    return null;
  }
  const [first, second] = source.split('?')[0].split('/');
  return first.startsWith('@') ? (second ? `${first}/${second}` : null) : first;
};

const typesPackage = (name) => `@types/${name.replace(/^@/, '').replace('/', '__')}`;

const declares = (manifest, fields, name) =>
  fields.some(
    (field) => manifest?.[field]?.[name] !== undefined || manifest?.[field]?.[typesPackage(name)] !== undefined,
  );

/**
 * ESLint rule requiring every imported package to be declared in the package's own manifest.
 *
 * Shipped source may import only production dependencies, so that a consumer who installs the package gets
 * everything it loads. Tests and stories may also import `devDependencies`, and anything the workspace root
 * declares, since shared test tooling is declared there once.
 *
 * Whether a package MAY be declared at all is a separate question, which `scripts/check-slices.mjs` answers.
 */
export default {
  meta: {
    type: 'problem',
    docs: {
      description: 'require imported packages to be declared in package.json',
      category: 'Best Practices',
      recommended: false,
    },
    schema: [
      {
        type: 'object',
        properties: {
          // Treat every file as a dev file, for packages that are never installed as a dependency.
          allowDev: { type: 'boolean' },
          // Workspace-relative JSON file whose `imports` maps a package to the dependencies it may import undeclared.
          baseline: { type: 'string' },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      devOnly: "'{{name}}' is only a devDependency of {{owner}}. Shipped source needs it in dependencies.",
      undeclared: "'{{name}}' is not declared in the package.json of {{owner}}.",
    },
  },
  create: (context) => {
    const filename = context.filename ?? context.getFilename();
    const { owner, root } = findManifests(filename);
    if (!owner) {
      return {};
    }

    const { allowDev = false, baseline } = context.options[0] ?? {};
    const known =
      root && baseline ? (readJson(path.join(root.dir, baseline))?.imports?.[owner.manifest.name] ?? []) : [];
    const relative = `/${path.relative(owner.dir, filename).split(path.sep).join('/')}`;
    // Only `src` is shipped; scripts and configs beside it run in the workspace.
    const dev =
      allowDev || !relative.startsWith('/src/') || DEFAULT_DEV_FILES.some((pattern) => pattern.test(relative));

    const check = (source) => {
      if (typeof source?.value !== 'string') {
        return;
      }
      const name = packageName(source.value);
      if (!name || name === owner.manifest.name || known.includes(name)) {
        return;
      }
      if (declares(owner.manifest, dev ? ALL_FIELDS : PRODUCTION_FIELDS, name)) {
        return;
      }
      if (dev && declares(root?.manifest, ALL_FIELDS, name)) {
        return;
      }
      context.report({
        node: source,
        messageId: declares(owner.manifest, ['devDependencies'], name) ? 'devOnly' : 'undeclared',
        data: { name, owner: owner.manifest.name },
      });
    };

    return {
      ImportDeclaration: (node) => check(node.source),
      ExportNamedDeclaration: (node) => check(node.source),
      ExportAllDeclaration: (node) => check(node.source),
      ImportExpression: (node) => check(node.source),
    };
  },
};
