//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { readFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { parseSync } from 'oxc-parser';

/**
 * Library declarations read on demand from `node_modules`, which the index leaves out: a package's
 * type declarations are found as TypeScript finds them, and the name is looked up in their syntax.
 */

/** One declaration of the name, or the whole module a namespace export names. */
export type Found = {
  /** Absolute path of the declaring file. */
  readonly file: string;
  /** The declaration's spans, by offset; none for a module. */
  readonly spans: readonly { readonly start: number; readonly end: number; readonly kind: string }[];
  readonly code: string;
  /** The package the file belongs to, with its version. */
  readonly packageName?: string;
};

/** How far re-exports are followed; a deep barrel chain past this is not worth reading. */
const MAX_HOPS = 12;

const DECLARATION_FILE = /\.d\.[cm]?ts$/;

type Manifest = {
  readonly name?: string;
  readonly version?: string;
  readonly types?: string;
  readonly typings?: string;
  readonly main?: string;
  readonly exports?: unknown;
};

const readText = (path: string) => Effect.promise(() => readFile(path, 'utf8').catch(() => undefined));

const readManifest = (path: string) =>
  Effect.map(readText(path), (text): Manifest | undefined => {
    if (text === undefined) {
      return undefined;
    }
    try {
      const parsed: unknown = JSON.parse(text);
      return typeof parsed === 'object' && parsed !== null ? parsed : undefined;
    } catch {
      return undefined;
    }
  });

/** The package a bare specifier names, and the subpath under it (`.` for its root). */
export const splitSpecifier = (specifier: string): { readonly name: string; readonly subpath: string } => {
  const parts = specifier.split('/');
  const size = specifier.startsWith('@') ? 2 : 1;
  const rest = parts.slice(size).join('/');
  return { name: parts.slice(0, size).join('/'), subpath: rest === '' ? '.' : `./${rest}` };
};

/** The `@types` package that carries a package's declarations when it ships none (`@scope/x` → `@types/scope__x`). */
const typesPackage = (name: string): string =>
  `@types/${name.startsWith('@') ? name.slice(1).replace('/', '__') : name}`;

/** A conditional export's target: `types` first, as TypeScript reads it, then the module the runtime would load. */
const conditionTarget = (value: unknown): string | undefined => {
  if (typeof value === 'string') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(conditionTarget).find((target) => target !== undefined);
  }
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const conditions = new Map(Object.entries(value));
  for (const key of ['types', 'typings', 'import', 'module', 'default', 'node', 'require']) {
    const target = conditions.has(key) ? conditionTarget(conditions.get(key)) : undefined;
    if (target !== undefined) {
      return target;
    }
  }
  return undefined;
};

/** The file `exports` maps `subpath` to, a `*` pattern included; `undefined` when the map has no such subpath. */
export const exportTarget = (exports: unknown, subpath: string): string | undefined => {
  if (exports === undefined || exports === null) {
    return undefined;
  }
  const entries =
    typeof exports === 'object' && !Array.isArray(exports) ? Object.entries(exports) : [['.', exports] as const];
  // A map of conditions alone is the root entry's.
  const map = entries.every(([key]) => key.startsWith('.')) ? new Map(entries) : new Map([['.', exports]]);
  if (map.has(subpath)) {
    return conditionTarget(map.get(subpath));
  }
  for (const [key, value] of map) {
    const star = key.indexOf('*');
    if (star < 0) {
      continue;
    }
    const [head, tail] = [key.slice(0, star), key.slice(star + 1)];
    if (subpath.startsWith(head) && subpath.endsWith(tail) && subpath.length >= head.length + tail.length) {
      const matched = subpath.slice(head.length, subpath.length - tail.length);
      return conditionTarget(value)?.replaceAll('*', matched);
    }
  }
  return undefined;
};

/** The declaration files a module path may stand for, as TypeScript tries them. */
export const declarationCandidates = (path: string): string[] => {
  if (DECLARATION_FILE.test(path)) {
    return [path];
  }
  const stem = path.replace(/\.[cm]?[jt]sx?$/, '');
  const ext = /\.([cm]?)[jt]sx?$/.exec(path)?.[1] ?? '';
  return [...new Set([`${stem}.d.${ext}ts`, `${stem}.d.ts`, `${path}/index.d.ts`, `${stem}/index.d.ts`])];
};

const firstReadable = (paths: readonly string[]) =>
  Effect.gen(function* () {
    for (const path of paths) {
      const code = yield* readText(path);
      if (code !== undefined) {
        return { path, code };
      }
    }
    return undefined;
  });

/** The declaration file of a bare specifier, looked for in each `node_modules` from `fromDir` up. */
export const resolvePackage = (specifier: string, fromDir: string) =>
  Effect.gen(function* () {
    const { name, subpath } = splitSpecifier(specifier);
    for (let dir = fromDir; ; dir = dirname(dir)) {
      for (const candidate of [name, typesPackage(name)]) {
        const packageDir = join(dir, 'node_modules', candidate);
        const manifest = yield* readManifest(join(packageDir, 'package.json'));
        if (!manifest) {
          continue;
        }
        const target =
          exportTarget(manifest.exports, subpath) ??
          (subpath === '.' ? (manifest.types ?? manifest.typings ?? manifest.main ?? 'index.js') : subpath);
        const found = yield* firstReadable(declarationCandidates(join(packageDir, target)));
        if (found) {
          return {
            ...found,
            packageName:
              manifest.version === undefined ? manifest.name : `${manifest.name ?? name}@${manifest.version}`,
          };
        }
      }
      if (dirname(dir) === dir) {
        return undefined;
      }
    }
  });

type Node = { readonly type: string; readonly start: number; readonly end: number; readonly [key: string]: unknown };

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string';

const field = (node: Node, key: string): unknown => node[key];

const nameOf = (value: unknown): string | undefined => {
  if (!isNode(value)) {
    return undefined;
  }
  const name = field(value, 'name');
  const raw = field(value, 'value');
  return typeof name === 'string' ? name : typeof raw === 'string' ? raw : undefined;
};

const KINDS: Record<string, string> = {
  FunctionDeclaration: 'function',
  TSDeclareFunction: 'function',
  ClassDeclaration: 'class',
  TSInterfaceDeclaration: 'interface',
  TSTypeAliasDeclaration: 'type',
  TSEnumDeclaration: 'enum',
  TSModuleDeclaration: 'namespace',
  VariableDeclaration: 'variable',
};

/** The names a declaration statement binds. */
const declaredNames = (node: Node): string[] => {
  if (node.type === 'VariableDeclaration') {
    const declarations = field(node, 'declarations');
    return Array.isArray(declarations)
      ? declarations
          .flatMap((each) => (isNode(each) ? [nameOf(field(each, 'id'))] : []))
          .filter((name) => name !== undefined)
      : [];
  }
  const name = nameOf(field(node, 'id'));
  return name === undefined ? [] : [name];
};

type Step =
  | { readonly kind: 'spans'; readonly spans: Found['spans'] }
  | { readonly kind: 'follow'; readonly specifier: string; readonly name: string | undefined };

/**
 * Where `name` is in one module's syntax: its own declarations (an interface and a function of one
 * name are both kept), or the module to follow (`export { x as name } from`, `export * as name from`,
 * a bare `export *`) and the name to look for there (`undefined` for the module itself).
 */
export const lookup = (path: string, code: string, name: string, rest: readonly string[] = []): Step[] => {
  const { program } = parseSync(path, code);
  const body: unknown[] = program.body;
  const statements = body.filter(isNode);
  // `Schema.Type` names a declaration inside `declare namespace Schema`; the namespace alone is far too much to read.
  const inNamespace = (scope: readonly Node[], names: readonly string[]): Found['spans'] => {
    const [head, ...tail] = names;
    const matches = scope.flatMap((statement) => {
      const inner = statement.type === 'ExportNamedDeclaration' ? field(statement, 'declaration') : statement;
      return isNode(inner) && KINDS[inner.type] && head !== undefined && declaredNames(inner).includes(head)
        ? [{ statement, inner }]
        : [];
    });
    if (tail.length === 0) {
      return matches.map(({ statement, inner }) => ({
        start: statement.start,
        end: statement.end,
        kind: KINDS[inner.type],
      }));
    }
    return matches.flatMap(({ inner }) => {
      const block = field(inner, 'body');
      const members = isNode(block) ? field(block, 'body') : undefined;
      return inner.type === 'TSModuleDeclaration' && Array.isArray(members)
        ? inNamespace(members.filter(isNode), tail)
        : [];
    });
  };
  const local = (wanted: string) =>
    statements.flatMap((statement) => {
      const inner = statement.type === 'ExportNamedDeclaration' ? field(statement, 'declaration') : statement;
      return isNode(inner) && KINDS[inner.type] && declaredNames(inner).includes(wanted)
        ? [{ start: statement.start, end: statement.end, kind: KINDS[inner.type] }]
        : [];
    });

  const exported = statements.flatMap((statement) => {
    const inner = statement.type === 'ExportNamedDeclaration' ? field(statement, 'declaration') : undefined;
    return isNode(inner) && KINDS[inner.type] && declaredNames(inner).includes(name)
      ? [{ start: statement.start, end: statement.end, kind: KINDS[inner.type] }]
      : [];
  });
  if (exported.length > 0) {
    for (let depth = rest.length; depth > 0; depth--) {
      const nested = inNamespace(
        statements.filter((statement) => statement.type === 'ExportNamedDeclaration'),
        [name, ...rest.slice(0, depth)],
      );
      if (nested.length > 0) {
        return [{ kind: 'spans', spans: nested }];
      }
    }
    return [{ kind: 'spans', spans: exported }];
  }

  const steps: Step[] = [];
  const stars: Step[] = [];
  for (const statement of statements) {
    const source = nameOf(field(statement, 'source'));
    if (statement.type === 'ExportAllDeclaration' && source !== undefined) {
      const as = nameOf(field(statement, 'exported'));
      if (as === name) {
        steps.push({ kind: 'follow', specifier: source, name: undefined });
      } else if (as === undefined) {
        stars.push({ kind: 'follow', specifier: source, name });
      }
    }
    if (statement.type === 'ExportNamedDeclaration') {
      const specifiers = field(statement, 'specifiers');
      for (const specifier of Array.isArray(specifiers) ? specifiers.filter(isNode) : []) {
        if (nameOf(field(specifier, 'exported')) !== name) {
          continue;
        }
        const imported = nameOf(field(specifier, 'local')) ?? name;
        if (source !== undefined) {
          steps.push({ kind: 'follow', specifier: source, name: imported === '*' ? undefined : imported });
        } else {
          const spans = local(imported);
          if (spans.length > 0) {
            steps.push({ kind: 'spans', spans });
          }
        }
      }
    }
    if (statement.type === 'ExportDefaultDeclaration' && name === 'default') {
      steps.push({
        kind: 'spans',
        spans: [{ start: statement.start, end: statement.end, kind: 'default' }],
      });
    }
  }
  // A star re-export only reaches what no named export of this module took.
  return [...steps, ...stars];
};

/** The module a specifier in a declaration file names: a relative one beside it, a bare one as a package. */
const follow = (from: string, specifier: string) =>
  specifier.startsWith('.')
    ? firstReadable(declarationCandidates(join(dirname(from), specifier)))
    : Effect.map(resolvePackage(specifier, dirname(from)), (found) =>
        found ? { path: found.path, code: found.code } : undefined,
      );

/**
 * The declaration of `chain` (a dotted name, its head imported from `specifier`) as the library's
 * types declare it, starting from the importing file's directory; a namespace in the chain opens its
 * module, so `Schema.Struct` reaches `Struct` in effect's `Schema.d.ts`.
 */
export const find = (specifier: string, chain: readonly string[], fromDir: string) =>
  Effect.gen(function* () {
    const entry = yield* resolvePackage(specifier, fromDir);
    if (!entry) {
      return undefined;
    }
    const seen = new Set<string>();
    const search = (
      path: string,
      code: string,
      names: readonly string[],
      hops: number,
    ): Effect.Effect<Found | undefined> =>
      Effect.gen(function* () {
        const [name, ...rest] = names;
        if (name === undefined) {
          return { file: path, spans: [], code, packageName: entry.packageName };
        }
        const key = `${path}#${names.join('.')}`;
        if (hops > MAX_HOPS || seen.has(key)) {
          return undefined;
        }
        seen.add(key);
        for (const step of lookup(path, code, name, rest)) {
          if (step.kind === 'spans') {
            return { file: path, spans: step.spans, code, packageName: entry.packageName };
          }
          const next = yield* follow(path, step.specifier);
          if (!next) {
            continue;
          }
          const found = yield* search(
            next.path,
            next.code,
            step.name === undefined ? rest : [step.name, ...rest],
            hops + 1,
          );
          if (found) {
            return found;
          }
        }
        return undefined;
      });
    return yield* search(entry.path, entry.code, chain, 0);
  });

/** A path as a card shows it: under the repository when it is, else as it is. */
export const displayPath = (root: string, path: string): string => {
  const inside = relative(root, path);
  return inside.startsWith('..') ? path : inside.split(sep).join('/');
};
