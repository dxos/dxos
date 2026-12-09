//
// Copyright 2026 DXOS.org
//
// @import-as-namespace
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { readFile } from 'node:fs/promises';
import { basename, dirname, join, normalize } from 'node:path';
import { parseSync } from 'oxc-parser';

import * as Ontology from '../Ontology.ts';
import type * as Store from '../Store.ts';
import * as Git from './Git.ts';
import * as Library from './Library.ts';
import * as Protocol from './Protocol.ts';

/**
 * The repository as one tree: directories from the repository root down to each package, then the
 * package's public surface — its entrypoints, what each one exports, and, under a namespace export,
 * the members of the module it stands for.
 *
 * Nodes are addressed by string ids the client hands back to ask for their children, so the tree
 * is walked lazily: a request names the branches it needs and gets back their children, never
 * anything deeper. Every id kind resolves with a fixed query batched over all requested ids.
 */

export const REPO = 'repo:';
export const DIR = 'dir:';
export const PACKAGE = 'pkg:';
/** A folder inside a package's `src`, by its repository-relative path. */
export const FOLDER = 'src:';
export const MODULE = 'mod:';
export const SYMBOL = 'sym:';
/** A package's stories, and its tests: groups beside its `src`, by the package's IRI. */
export const STORIES = 'stories:';
export const TESTS = 'tests:';
/** A story module and a test file, as a suite: their stories, or their groups and tests, by the file's IRI. */
export const STORY_FILE = 'stf:';
export const TEST_FILE = 'tsf:';
/** A group or test in a test file: the file's IRI, then its place among its siblings at each depth (`2.0`). */
export const TEST_CASE = 'tst:';
/** A Deus spec (`.mdl`), as a branch onto its blocks; and one of its blocks, by the block's IRI. */
export const SPEC_FILE = 'spec:';
export const SPEC_BLOCK = 'blk:';

export const DEUS = `PREFIX deus: <${Ontology.PREFIX}>`;

/** An IRI the store minted; anything else in a request is dropped rather than spliced into SPARQL. */
const INVALID_IRI = /[<>"{}|^`\\\s]/;
export const isIndexIri = (iri: string): boolean => iri.startsWith(Ontology.IRI_BASE) && !INVALID_IRI.test(iri);
export const values = (iris: readonly string[]): string => iris.map((iri) => `<${iri}>`).join(' ');

/** A SPARQL string literal; JSON's escapes are a subset of SPARQL's. */
export const literal = (value: string): string => JSON.stringify(value);

const byLabel = (left: Protocol.TreeNode, right: Protocol.TreeNode): number =>
  Number(right.branch) - Number(left.branch) || left.label.localeCompare(right.label, 'en', { sensitivity: 'base' });

/** A module's exports first, then what it keeps to itself, each part as `byLabel` orders it. */
const byExported = (left: Protocol.TreeNode, right: Protocol.TreeNode): number =>
  Number(right.exported !== false) - Number(left.exported !== false) || byLabel(left, right);

type Package = { readonly iri: string; readonly name: string; readonly path: string };

const PACKAGES = `${DEUS}
SELECT ?pkg ?name ?path WHERE { ?pkg a deus:Package ; deus:name ?name ; deus:packagePath ?path . FILTER(?path != "") }`;

const entriesQuery = (packages: readonly string[]) => `${DEUS}
SELECT ?pkg ?file ?path WHERE {
  VALUES ?pkg { ${values(packages)} }
  ?pkg deus:entry ?file . ?file deus:path ?path .
}`;

/** Tests and stories are not part of what a package is made of, so the source tree leaves them out. */
const NOT_TEST = `FILTER(!REGEX(?path, "\\\\.(test|stories|spec)\\\\.tsx?$"))`;

// Every TypeScript module below a folder, at any depth; the folder's own rows are derived from the paths.
// An entry of its package is marked, with its package's path, so its row can be the package's entry row.
const sourceFilesQuery = (folder: string) => `${DEUS}
SELECT ?file ?path ?entryOf WHERE {
  ?file deus:path ?path ; deus:language "typescript" .
  FILTER(STRSTARTS(?path, ${literal(`${folder}/`)}))
  ${NOT_TEST}
  OPTIONAL { ?pkg deus:entry ?file ; deus:packagePath ?entryOf }
}`;

// Prose and specs: what the tree lists beside the code, wherever they sit.
const DOCS_QUERY = `${DEUS}
SELECT ?file ?path ?language WHERE {
  VALUES ?language { "markdown" "mdl" }
  ?file deus:path ?path ; deus:language ?language .
}`;

// Every block of each spec, with the block it sits in, if any: a block's row needs to know whether it has children.
const blocksQuery = (files: readonly string[]) => `${DEUS}
SELECT ?file ?block ?type ?name ?blockId ?line ?parent WHERE {
  VALUES ?file { ${values(files)} }
  ?file deus:declaresBlock ?block .
  ?block deus:blockType ?type ; deus:line ?line .
  OPTIONAL { ?block deus:name ?name }
  OPTIONAL { ?block deus:blockId ?blockId }
  OPTIONAL { ?block deus:partOf ?parent }
}`;

const blockFilesQuery = (blocks: readonly string[]) => `${DEUS}
SELECT DISTINCT ?file WHERE {
  VALUES ?block { ${values(blocks)} }
  ?file deus:declaresBlock ?block .
}`;

const blockQuery = (block: string) => `${DEUS}
SELECT ?file ?path ?type ?name ?blockId ?line ?body ?packageName WHERE {
  ?file deus:declaresBlock <${block}> ; deus:path ?path .
  <${block}> deus:blockType ?type ; deus:line ?line ; deus:body ?body .
  OPTIONAL { <${block}> deus:name ?name }
  OPTIONAL { <${block}> deus:blockId ?blockId }
  OPTIONAL { ?file deus:inPackage ?pkg . ?pkg deus:name ?packageName }
} LIMIT 1`;

/** The last line of the block whose header is `start`: its body is every line indented past the header, blanks between. */
export const blockEnd = (lines: readonly string[], start: number): number => {
  const indent = /^\s*/.exec(lines[start] ?? '')?.[0].length ?? 0;
  let end = start;
  for (let index = start + 1; index < lines.length; index++) {
    const line = lines[index];
    if (line.trim().length === 0) {
      continue;
    }
    if ((/^\s*/.exec(line)?.[0].length ?? 0) <= indent) {
      break;
    }
    end = index;
  }
  return end;
};

/** What a file's card calls it: prose and specs are no modules. */
const fileKind = (path: string): string =>
  /\.mdx?$/.test(path) ? 'markdown' : path.endsWith('.mdl') ? 'spec' : 'module';

/** A README first, then the rest by name: where a reader starts. */
const byReadme = (left: Protocol.TreeNode, right: Protocol.TreeNode): number =>
  Number(/^readme\b/i.test(right.label)) - Number(/^readme\b/i.test(left.label)) || byLabel(left, right);

/** A doc file's row: a spec is a branch onto its blocks; Markdown is a leaf whose card is the file. */
const docNode = (row: Store.Binding): Protocol.TreeNode =>
  new Protocol.TreeNode({
    id: `${row.language === 'mdl' ? SPEC_FILE : MODULE}${row.file}`,
    label: row.path.split('/').at(-1) ?? row.path,
    kind: 'file',
    branch: row.language === 'mdl',
  });

/** How a block reads in the tree: its type, then what it names (`feature F-1`, `type Document`). */
const blockLabel = (row: Store.Binding): string => {
  const head = row.blockId === undefined ? row.type : `${row.type} ${row.blockId}`;
  return row.name === undefined ? head : row.blockId === undefined ? `${head} ${row.name}` : `${head}: ${row.name}`;
};

const blockNode = (row: Store.Binding, branch: boolean): Protocol.TreeNode =>
  new Protocol.TreeNode({
    id: `${SPEC_BLOCK}${row.block}`,
    label: blockLabel(row),
    kind: 'symbol',
    branch,
    detail: 'block',
  });

/** Each requested spec's top-level blocks, and each requested block's own, in the order the file has them. */
export const specChildren = (
  rows: readonly Store.Binding[],
  ids: readonly string[],
): Map<string, Protocol.TreeNode[]> => {
  const blocks = new Map(rows.map((row) => [row.block, row]));
  const parents = new Set(rows.flatMap((row) => (row.parent === undefined ? [] : [row.parent])));
  const ordered = [...blocks.values()].toSorted((left, right) => Number(left.line) - Number(right.line));
  return new Map(
    ids.map((id) => {
      const spec = id.startsWith(SPEC_FILE) ? id.slice(SPEC_FILE.length) : undefined;
      const block = id.startsWith(SPEC_BLOCK) ? id.slice(SPEC_BLOCK.length) : undefined;
      const nodes = ordered
        .filter((row) => (spec === undefined ? row.parent === block : row.file === spec && row.parent === undefined))
        .map((row) => blockNode(row, parents.has(row.block)));
      return [id, nodes];
    }),
  );
};

/** The doc files directly in `dir`, and the subdirectories (not in `skip`) that hold any further down. */
export const docsIn = (rows: readonly Store.Binding[], dir: string, skip: ReadonlySet<string> = new Set()) => {
  const prefix = dir === '' ? '' : `${dir}/`;
  const files: Protocol.TreeNode[] = [];
  const subdirs = new Set<string>();
  for (const row of rows) {
    if (!row.path.startsWith(prefix)) {
      continue;
    }
    const rest = row.path.slice(prefix.length);
    const slash = rest.indexOf('/');
    if (slash < 0) {
      files.push(docNode(row));
    } else if (!skip.has(rest.slice(0, slash))) {
      subdirs.add(rest.slice(0, slash));
    }
  }
  return { files: files.toSorted(byReadme), subdirs: [...subdirs].toSorted() };
};

const hasSourcesQuery = (pkg: Package) => `${DEUS}
ASK {
  ?file deus:inPackage <${pkg.iri}> ; deus:path ?path ; deus:language "typescript" .
  FILTER(STRSTARTS(?path, ${literal(`${pkg.path}/src/`)}))
  ${NOT_TEST}
}`;

// A package's story modules and test files, with what each declares.
const suitesQuery = (packages: readonly string[]) => `${DEUS}
SELECT ?pkg ?file ?path ?stories ?tests ?title WHERE {
  VALUES ?pkg { ${values(packages)} }
  ?file deus:inPackage ?pkg ; deus:path ?path .
  OPTIONAL { ?file deus:stories ?stories }
  OPTIONAL { ?file deus:tests ?tests }
  OPTIONAL { ?file deus:storyTitle ?title }
  FILTER(BOUND(?stories) || BOUND(?tests))
}`;

const fileSuiteQuery = (files: readonly string[]) => `${DEUS}
SELECT ?file ?path ?stories ?tests WHERE {
  VALUES ?file { ${values(files)} }
  ?file deus:path ?path .
  OPTIONAL { ?file deus:stories ?stories }
  OPTIONAL { ?file deus:tests ?tests }
}`;

/** A file's facts as JSON, or none when absent or unreadable: a store written by an older indexer may hold anything. */
const parseFacts = <A>(schema: Schema.Codec<A>, literal: string | undefined): A[] => {
  if (literal === undefined) {
    return [];
  }
  try {
    return Schema.decodeUnknownSync(Schema.Array(schema))(JSON.parse(literal)).slice();
  } catch {
    return [];
  }
};

/** The test at a case id's place in its file's tests: `undefined` for a place that names none. */
const testAt = (tests: readonly Ontology.TestFact[], place: string): Ontology.TestFact | undefined => {
  let level: readonly Ontology.TestFact[] | undefined = tests;
  let found: Ontology.TestFact | undefined;
  for (const index of place.split('.')) {
    found = level?.[Number(index)];
    level = found?.children;
  }
  return found;
};

/** The tree rows for a level of a test file's tests. */
const testNodes = (file: string, prefix: string, tests: readonly Ontology.TestFact[]): Protocol.TreeNode[] =>
  tests.map(
    (test, index) =>
      new Protocol.TreeNode({
        id: `${TEST_CASE}${file}|${prefix}${index}`,
        label: test.name,
        kind: 'symbol',
        branch: (test.children?.length ?? 0) > 0,
        detail: test.kind,
      }),
  );

const fileQuery = (file: string) => `${DEUS}
SELECT ?path ?pkg WHERE { <${file}> deus:path ?path . OPTIONAL { <${file}> deus:inPackage ?pkg } } LIMIT 1`;

const entryQuery = (pkg: string, file: string) => `${DEUS}
ASK { <${pkg}> deus:entry <${file}> }`;

const declarationQuery = (symbol: string) => `${DEUS}
SELECT ?file ?exported WHERE { ?file deus:declares <${symbol}> . OPTIONAL { <${symbol}> deus:exported ?exported } } LIMIT 1`;

/**
 * Which entry of its package exposes a symbol, and how: declared by the entry itself, behind a
 * namespace the entry exports, or through a chain of `export *`. The tree shows a symbol under the
 * entry that reaches it, so its path goes through one of these.
 */
const exposureQuery = (symbol: string) => `${DEUS}
SELECT ?entry ?namespace ?via WHERE {
  ?file deus:declares <${symbol}> ; deus:inPackage ?pkg .
  ?pkg deus:entry ?entry .
  {
    ?entry deus:declares <${symbol}> . BIND("direct" AS ?via)
  } UNION {
    ?entry deus:declares ?namespace . ?namespace deus:namespaceOf ?file . BIND("namespace" AS ?via)
  } UNION {
    ?entry deus:reexports+ ?file . BIND("star" AS ?via)
  }
}`;

const VIA_RANK: Record<string, number> = { direct: 0, star: 1, namespace: 2 };

/** Every manifest exports its own `package.json`; as a tree row it is noise, and the package's card already shows it. */
const isManifest = (path: string): boolean => path.endsWith('/package.json');

// A named re-export takes the kind of what it resolves to, so `export { DXN } from` reads as the class it is.
// Declarations the module keeps to itself come too, marked; the synthetic top-level symbol is not one.
const declarationsQuery = (modules: readonly string[]) => `${DEUS}
SELECT ?module ?symbol ?name ?declKind ?real ?realKind ?target ?snippet ?members ?realMembers ?typeTerm ?realTypeTerm ?realSnippet ?defaultExport ?exported WHERE {
  VALUES ?module { ${values(modules)} }
  ?module deus:declares ?symbol .
  ?symbol deus:name ?name ; deus:kind ?declKind .
  FILTER(?declKind != "top-level")
  OPTIONAL { ?symbol deus:exported ?exported }
  OPTIONAL {
    ?symbol deus:resolvesTo ?real . ?real deus:kind ?realKind .
    OPTIONAL { ?real deus:typeTerm ?realTypeTerm }
    OPTIONAL { ?real deus:snippet ?realSnippet }
    OPTIONAL { ?real deus:members ?realMembers }
  }
  OPTIONAL { ?symbol deus:namespaceOf ?target }
  OPTIONAL { ?symbol deus:snippet ?snippet }
  OPTIONAL { ?symbol deus:members ?members }
  OPTIONAL { ?symbol deus:typeTerm ?typeTerm }
  OPTIONAL { ?symbol deus:defaultExport ?defaultExport }
}`;

/** A row's semantic kind, from the declaration a re-export resolves to when it does. */
const rowKind = (row: Store.Binding): string =>
  semanticKind({
    kind: row.declKind ?? row.kind,
    realKind: row.realKind,
    typeTerm: row.realTypeTerm ?? row.typeTerm,
    snippet: row.realSnippet ?? row.snippet,
    path: pathOfSymbol(row.real ?? row.symbol),
  });

// A named re-export has no members of its own; it lists those of the declaration it resolves to, which owns them.
const membersQuery = (symbols: readonly string[]) => `${DEUS}
SELECT ?symbol ?owner ?members WHERE {
  VALUES ?symbol { ${values(symbols)} }
  { ?symbol deus:members ?members . BIND(?symbol AS ?owner) }
  UNION
  { ?symbol deus:resolvesTo ?owner . ?owner deus:members ?members . FILTER NOT EXISTS { ?symbol deus:members ?own } }
}`;

/** A member of a class, interface or object type, by its owner and name (`static ` first for a static one). */
export const MEMBER = 'mem:';

export const memberKey = (member: Ontology.MemberFact): string =>
  `${member.static === true ? 'static ' : ''}${member.name}`;

/** A member's tree id, under its owner symbol. */
export const memberId = (symbol: string, member: Ontology.MemberFact): string =>
  `${MEMBER}${symbol}|${memberKey(member)}`;

/** The members a symbol's `deus:members` literal lists; a literal that does not decode lists none. */
export const parseMembers = (literal: string | undefined): Ontology.MemberFact[] => {
  if (!literal) {
    return [];
  }
  try {
    return Schema.decodeUnknownSync(Schema.Array(Ontology.MemberFact))(JSON.parse(literal)).slice();
  } catch {
    return [];
  }
};

const memberNodes = (symbol: string, literal: string | undefined): Protocol.TreeNode[] =>
  parseMembers(literal).map(
    (member) =>
      new Protocol.TreeNode({
        id: memberId(symbol, member),
        label: member.static === true ? `static ${member.name}` : member.name,
        kind: 'member',
        branch: false,
        detail: member.kind,
      }),
  );

const OPENERS: Record<string, string> = { '(': ')', '[': ']', '{': '}', '<': '>' };

/** The index just past the bracket closing the one at `start`, or -1 when the snippet ends first. */
const closeOf = (text: string, start: number): number => {
  const stack: string[] = [];
  for (let index = start; index < text.length; index++) {
    const char = text[index];
    // `=>` inside a parameter's function type is an arrow, not a closing angle bracket.
    if (char === '>' && text[index - 1] === '=') {
      continue;
    }
    if (OPENERS[char]) {
      stack.push(OPENERS[char]);
    } else if (char === stack.at(-1)) {
      stack.pop();
      if (stack.length === 0) {
        return index + 1;
      }
    }
  }
  return -1;
};

/**
 * Whether a declaration's snippet initializes it with a function: `= (…) =>`, `= async x =>`,
 * `= <T>(…): R =>`, `= function`. Brackets are matched, so a default parameter or a parameter of
 * function type (`(dir = defaultDir())`, `(f: (x: number) => void)`) does not end the parameter list.
 */
export const isFunctionInitializer = (snippet: string): boolean => {
  // The initializer's `=`: the first at depth zero that is no `=>`, `==` or part of one.
  let depth = 0;
  let at = -1;
  for (let index = 0; index < snippet.length && at < 0; index++) {
    const char = snippet[index];
    if ('([{'.includes(char)) {
      depth++;
    } else if (')]}'.includes(char)) {
      depth--;
    } else if (
      char === '=' &&
      depth === 0 &&
      !'=>'.includes(snippet[index + 1] ?? '') &&
      !'=!<>'.includes(snippet[index - 1])
    ) {
      at = index;
    }
  }
  if (at < 0) {
    return false;
  }
  let rest = snippet.slice(at + 1).trimStart();
  rest = rest.replace(/^async\b\s*/, '');
  if (/^function\b/.test(rest) || /^[A-Za-z_$][\w$]*\s*=>/.test(rest)) {
    return true;
  }
  if (rest.startsWith('<')) {
    const end = closeOf(rest, 0);
    rest = end < 0 ? '' : rest.slice(end).trimStart();
  }
  if (!rest.startsWith('(')) {
    return false;
  }
  const end = closeOf(rest, 0);
  if (end < 0) {
    return false;
  }
  rest = rest.slice(end).trimStart();
  if (rest.startsWith('=>')) {
    return true;
  }
  if (!rest.startsWith(':')) {
    return false;
  }
  // A return type, then the arrow: the first `=>` outside its brackets.
  depth = 0;
  for (let index = 1; index < rest.length; index++) {
    const char = rest[index];
    if (char === '=' && rest[index + 1] === '>') {
      if (depth === 0) {
        return true;
      }
      index++;
    } else if ('([{<'.includes(char)) {
      depth++;
    } else if (')]}>'.includes(char)) {
      depth--;
    }
  }
  return false;
};

/**
 * A class that is an error: it extends `Error`, an Effect tagged error (`Data.TaggedError(…)`,
 * `Schema.TaggedError<…>()(…)`), `BaseError.extend(…)`, or another class named as one (`…Error`) —
 * the classes `rules/10-effect.n3` types `deus:DomainError`, and plain JavaScript errors besides.
 */
const ERROR_CLASS = /\bclass\s+[\w$]+(?:\s*<[^{]*?>)?\s+extends\s+(?:[\w$]+\.)*(?:[\w$]*Error\b|BaseError\.extend\b)/;

/** A file whose code may hold JSX: where a React or Solid component is declared. */
const JSX_FILE = /\.[cm]?[jt]sx$/;

/** The name a declaring statement gives: `const Foo`, `function Foo`, `class Foo`. */
const DECLARED_NAME = /\b(?:const|let|var|function\*?|class)\s+([\w$]+)/;

/** A class component: one that extends React's `Component` or `PureComponent`. */
const COMPONENT_CLASS = /\bextends\s+(?:[\w$]+\.)?(?:Pure)?Component\b/;

/** A value made by wrapping a function (`forwardRef((props, ref) => …)`, `memo(function …)`, `composable<…>(…)`). */
const WRAPPED_FUNCTION = /=\s*[\w$.]+\s*(?:<[^=]*?>)?\s*\(\s*(?:async\s*)?(?:function\b|\(|[\w$]+\s*=>)/;

/**
 * Whether a declaration is a React or Solid component: named in PascalCase, declared in a JSX file,
 * and a function — or, given `shape`, a value whose snippet matches it (a wrapped function, a class
 * component). Neither framework marks a component otherwise, so the convention is what there is to read.
 */
const isComponent = (path: string | undefined, snippet: string, shape?: RegExp): boolean =>
  path !== undefined &&
  JSX_FILE.test(path) &&
  /^[A-Z]/.test(DECLARED_NAME.exec(snippet)?.[1] ?? '') &&
  (shape === undefined || shape.test(snippet));

/**
 * What a declaration is, which is what the tree and the palette label and draw it by: a `const` holding
 * a function is a function. Its inferred type says so (`deus:typeTerm`'s kind); where inference gave up,
 * the declaring statement still shows a function initializer. Anything else keeps the kind it was
 * declared as, a named re-export the kind of what it resolves to; a class that is an error is an `error`,
 * and a function (or class) that renders JSX by the frameworks' naming convention is a `component`.
 */
export const semanticKind = (row: {
  readonly kind: string;
  readonly realKind?: string;
  readonly typeTerm?: string;
  readonly snippet?: string;
  /** The declaring file, when known: a component is told apart by the JSX file it is declared in. */
  readonly path?: string;
}): string => {
  const kind = row.realKind ?? row.kind;
  const snippet = row.snippet ?? '';
  if (kind === 'class') {
    return ERROR_CLASS.test(snippet) ? 'error' : isComponent(row.path, snippet, COMPONENT_CLASS) ? 'component' : kind;
  }
  if (kind === 'function') {
    return isComponent(row.path, snippet) ? 'component' : kind;
  }
  if (kind !== 'variable') {
    return kind;
  }
  const typeKind = row.typeTerm ? /^\{"k":"(\w+)"/.exec(row.typeTerm)?.[1] : undefined;
  const isFunction =
    typeKind === 'function' ||
    ((typeKind === undefined || typeKind === 'unresolved') && isFunctionInitializer(snippet));
  if (isComponent(row.path, snippet, isFunction ? undefined : WRAPPED_FUNCTION)) {
    return 'component';
  }
  return isFunction ? 'function' : kind;
};

/** The repository path a symbol's IRI names its file by, or `undefined` for an IRI that is no file's. */
export const pathOfSymbol = (iri: string | undefined): string | undefined => {
  if (!iri?.startsWith(Ontology.FILE_BASE)) {
    return undefined;
  }
  const path = iri.slice(Ontology.FILE_BASE.length).split('#')[0];
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
};

/** Whether an export is its module's default: the parser marks it, since `export default class X` is named `X`. */
const isDefaultExport = (row: Store.Binding): boolean => row.defaultExport === 'true';

// `reexports` is one edge for every `export … from`; only a bare `export *` is not already a declared symbol.
const starsQuery = (modules: readonly string[]) => `${DEUS}
SELECT ?module ?target WHERE {
  VALUES ?module { ${values(modules)} }
  ?module deus:reexports ?target .
  FILTER NOT EXISTS { ?module deus:declares ?namespace . ?namespace deus:namespaceOf ?target }
  FILTER NOT EXISTS {
    ?module deus:declares ?named . ?named deus:kind "reexport" ; deus:aliasOf ?origin .
    FILTER(STRSTARTS(STR(?origin), CONCAT(STR(?target), "#")))
  }
}`;

const namespacesQuery = (symbols: readonly string[]) => `${DEUS}
SELECT ?symbol ?target WHERE { VALUES ?symbol { ${values(symbols)} } ?symbol deus:namespaceOf ?target }`;

/**
 * Every subpath key of a manifest's `exports`, by the repository-relative file it maps to. The
 * index records an entry as a file, not the key importers write, so the key is read back from the
 * manifest; a condition map is searched whole because the entry may be any of its targets.
 */
const subpathKeys = (root: string, pkg: Package): Effect.Effect<Map<string, string>> =>
  Effect.promise(() => readFile(join(root, pkg.path, 'package.json'), 'utf8').catch(() => '{}')).pipe(
    Effect.map((text) => {
      const keys = new Map<string, string>();
      const manifest: unknown = (() => {
        try {
          return JSON.parse(text);
        } catch {
          return {};
        }
      })();
      const exports = typeof manifest === 'object' && manifest !== null ? Reflect.get(manifest, 'exports') : undefined;
      const targets = (value: unknown): string[] =>
        typeof value === 'string'
          ? [value]
          : typeof value === 'object' && value !== null
            ? Object.values(value).flatMap(targets)
            : [];
      const add = (key: string, value: unknown) => {
        for (const target of targets(value)) {
          const path = normalize(join(pkg.path, target));
          if (!keys.has(path)) {
            keys.set(path, key);
          }
        }
      };
      if (typeof exports === 'string' || Array.isArray(exports)) {
        add('.', exports);
      } else if (typeof exports === 'object' && exports !== null) {
        const subpaths = Object.entries(exports).filter(([key]) => key.startsWith('.'));
        if (subpaths.length === 0) {
          add('.', exports);
        }
        for (const [key, value] of subpaths) {
          add(key, value);
        }
      }
      return keys;
    }),
  );

/** `.` first, then the subpaths in order. */
/** The detail that marks a package's `.` entry, the module a bare `import … from 'pkg'` resolves to. */
export const ROOT_ENTRY = '<root>';

/**
 * An entry named as the module file it is, relative to the package's `src` (or the package for a
 * file outside it): `./Aggregate.ts`, `./index.ts`. The tree is about modules, so a row reads as one.
 */
const entryLabel = (pkg: Package, path: string): string => {
  const inPackage = path.slice(pkg.path.length + 1);
  return `./${inPackage.startsWith('src/') ? inPackage.slice('src/'.length) : inPackage}`;
};

/** The root entry first, then the rest by name. */
const bySubpath = (left: Protocol.TreeNode, right: Protocol.TreeNode): number =>
  Number(right.detail === ROOT_ENTRY) - Number(left.detail === ROOT_ENTRY) || left.label.localeCompare(right.label);

const symbolQuery = (symbol: string) => `${DEUS}
SELECT ?name ?kind ?line ?endLine ?snippet ?members ?declarations ?typeTerm ?path ?canonical ?packageName WHERE {
  <${symbol}> deus:name ?name ; deus:kind ?kind .
  OPTIONAL { <${symbol}> deus:declarations ?declarations }
  OPTIONAL { <${symbol}> deus:typeTerm ?typeTerm }
  OPTIONAL { <${symbol}> deus:line ?line }
  OPTIONAL { <${symbol}> deus:endLine ?endLine }
  OPTIONAL { <${symbol}> deus:snippet ?snippet }
  OPTIONAL { <${symbol}> deus:members ?members }
  OPTIONAL { <${symbol}> deus:canonicalName ?canonical }
  ?file deus:declares <${symbol}> ; deus:path ?path .
  OPTIONAL { ?file deus:inPackage ?pkg . ?pkg deus:name ?packageName }
} LIMIT 1`;

// A file's package is the one it is in; a package's is itself.
const reexportsQuery = (file: string) => `${DEUS}
SELECT DISTINCT ?target WHERE { <${file}> deus:reexports ?target }`;

/** How many barrels a module card follows to the code they forward; a chain longer than this is shown where it stops. */
const MAX_FORWARDS = 4;

/** Whether a module's source is only `export … from` statements: a barrel, whose code is the module it forwards to. */
export const isBarrel = (path: string, code: string): boolean => {
  const { program, errors } = parseSync(path, code);
  return (
    errors.length === 0 &&
    program.body.length > 0 &&
    program.body.every(
      (statement) =>
        statement.type === 'ExportAllDeclaration' ||
        (statement.type === 'ExportNamedDeclaration' && statement.source !== null),
    )
  );
};

const pathQuery = (iri: string) => `${DEUS}
SELECT ?path ?name ?packageName WHERE {
  <${iri}> deus:path|deus:packagePath ?path .
  OPTIONAL { <${iri}> deus:name ?name }
  OPTIONAL { <${iri}> deus:inPackage ?pkg . ?pkg deus:name ?packageName }
} LIMIT 1`;

/** The most either relation list holds; a declaration used everywhere is not read row by row. */
export const MAX_RELATIONS = 200;

// The declaration on the other end of an edge, as a row: where it is declared and what it is.
const relatedDeclaration = `?file deus:declares ?other ; deus:path ?path .
  ?other deus:name ?name ; deus:kind ?kind .
  FILTER(?kind != "top-level")
  OPTIONAL { ?other deus:typeTerm ?typeTerm }
  OPTIONAL { ?other deus:snippet ?snippet }
  OPTIONAL { ?other deus:canonicalName ?canonical }
  OPTIONAL { ?other deus:exported ?exported }`;

// What a declaration names, as the declarations those references denote: a reference through a barrel
// (`file:<barrel>#X`) or a package (`module:<pkg>#X`) resolves to the declaration; one outside the index has none.
const dependenciesQuery = (symbol: string) => `${DEUS}
SELECT ?other ?edge ?name ?kind ?typeTerm ?snippet ?canonical ?path ?exported WHERE {
  VALUES ?edge { deus:apiDependsOn deus:implDependsOn }
  <${symbol}> ?edge ?ref .
  OPTIONAL { ?ref deus:resolvesTo ?real }
  BIND(COALESCE(?real, ?ref) AS ?other)
  ${relatedDeclaration}
}`;

// Who names a declaration, directly or through a barrel; a re-export is a way to reach it, not a use of it.
const dependantsQuery = (symbol: string) => `${DEUS}
SELECT ?other ?edge ?name ?kind ?typeTerm ?snippet ?canonical ?path ?exported WHERE {
  VALUES ?edge { deus:apiDependsOn deus:implDependsOn }
  { ?other ?edge <${symbol}> } UNION { ?ref deus:resolvesTo <${symbol}> . ?other ?edge ?ref }
  FILTER NOT EXISTS { ?other deus:resolvesTo ?anything }
  ${relatedDeclaration}
}`;

// What a declaration names outside the index: a package's export no indexed file declares (`storybook/test#within`).
const externalsQuery = (symbol: string) => `${DEUS}
SELECT ?ref ?edge WHERE {
  VALUES ?edge { deus:apiDependsOn deus:implDependsOn }
  <${symbol}> ?edge ?ref .
  FILTER(STRSTARTS(STR(?ref), ${literal(Ontology.MODULE_BASE)}))
  FILTER NOT EXISTS { ?ref deus:resolvesTo ?real }
}`;

// Which of a test's package references no indexed declaration answers.
const unresolvedQuery = (refs: readonly string[]) => `${DEUS}
SELECT ?ref WHERE {
  VALUES ?ref { ${values(refs)} }
  FILTER NOT EXISTS { ?ref deus:resolvesTo ?real }
}`;

/** An export outside the index, with the file that imports it: which `node_modules` it is read from depends on that. */
export const externalId = (moduleIri: string, from: string): string => `${Protocol.EXTERNAL}${moduleIri}|${from}`;

/** The specifier, dotted name and importing file an `ext:` id carries. */
export const parseExternalId = (
  id: string,
): { readonly specifier: string; readonly chain: string[]; readonly from: string } | undefined => {
  const body = id.startsWith(Protocol.EXTERNAL) ? id.slice(Protocol.EXTERNAL.length) : '';
  const bar = body.lastIndexOf('|');
  const iri = bar < 0 ? body : body.slice(0, bar);
  if (!iri.startsWith(Ontology.MODULE_BASE) || bar < 0) {
    return undefined;
  }
  const [module, name] = iri.slice(Ontology.MODULE_BASE.length).split('#');
  const decode = (text: string) => {
    try {
      return decodeURIComponent(text);
    } catch {
      return text;
    }
  };
  const from = body.slice(bar + 1);
  // An empty name is the module itself, as a namespace import names it.
  if (!module || name === undefined || from.split('/').includes('..')) {
    return undefined;
  }
  return { specifier: decode(module), chain: name === '' ? [] : decode(name).split('.'), from };
};

/**
 * Relations for references outside the index, one per export, named as imported (`within`,
 * `userEvent.click`) with the package as their path; after the indexed ones, by package, then name.
 */
export const externalsOf = (rows: readonly Store.Binding[], from: string): Protocol.Relation[] => {
  const byIri = new Map<string, boolean>();
  for (const row of rows) {
    byIri.set(row.ref, (byIri.get(row.ref) ?? false) || row.edge === Ontology.apiDependsOn.value);
  }
  return [...byIri.entries()]
    .flatMap(([iri, api]) => {
      const [module, name] = iri.slice(Ontology.MODULE_BASE.length).split('#');
      if (!module || !name) {
        return [];
      }
      const decode = (text: string) => {
        try {
          return decodeURIComponent(text);
        } catch {
          return text;
        }
      };
      return [
        new Protocol.Relation({
          node: new Protocol.TreeNode({
            id: externalId(iri, from),
            label: decode(name),
            kind: 'symbol',
            branch: false,
          }),
          via: api ? 'api' : 'impl',
          path: decode(module),
        }),
      ];
    })
    .toSorted((left, right) => left.path.localeCompare(right.path) || left.node.label.localeCompare(right.node.label));
};

// What a test names, as the declarations those references denote; a test's code is its body, so each is an impl use.
const testUsesQuery = (refs: readonly string[]) => `${DEUS}
SELECT ?other ?edge ?name ?kind ?typeTerm ?snippet ?canonical ?path ?exported WHERE {
  VALUES ?ref { ${values(refs)} }
  BIND(deus:implDependsOn AS ?edge)
  OPTIONAL { ?ref deus:resolvesTo ?real }
  BIND(COALESCE(?real, ?ref) AS ?other)
  ${relatedDeclaration}
}`;

// The test files whose top-level code names a declaration, directly or through a barrel, with their tests.
const testUsersQuery = (symbol: string) => `${DEUS}
SELECT DISTINCT ?file ?path ?tests WHERE {
  VALUES ?edge { deus:apiDependsOn deus:implDependsOn }
  { ?top ?edge <${symbol}> } UNION { ?ref deus:resolvesTo <${symbol}> . ?top ?edge ?ref }
  ?top deus:kind "top-level" .
  ?file deus:declares ?top ; deus:path ?path ; deus:tests ?tests .
}`;

// The barrel and package IRIs a reference to a declaration may name it by.
const aliasesQuery = (symbol: string) => `${DEUS}
SELECT ?ref WHERE { ?ref deus:resolvesTo <${symbol}> }`;

/**
 * The tests in a file that use any of `names`: the deepest that do, so a group is listed only when its
 * own lines (a `beforeEach`, a fixture) use it and none of its tests does.
 */
export const testUsers = (
  file: string,
  path: string,
  tests: readonly Ontology.TestFact[],
  names: ReadonlySet<string>,
): Protocol.Relation[] => {
  const visit = (level: readonly Ontology.TestFact[], prefix: string): Protocol.Relation[] =>
    level.flatMap((test, index) => {
      const place = `${prefix}${index}`;
      const nested = visit(test.children ?? [], `${place}.`);
      if (nested.length > 0) {
        return nested;
      }
      return (test.uses ?? []).some((iri) => names.has(iri))
        ? [
            new Protocol.Relation({
              node: new Protocol.TreeNode({
                id: `${TEST_CASE}${file}|${place}`,
                label: test.name,
                kind: 'symbol',
                branch: (test.children?.length ?? 0) > 0,
                detail: test.kind,
              }),
              via: 'impl',
              path,
            }),
          ]
        : [];
    });
  return visit(tests, '');
};

/** Every reference a file's tests make, or one test's and its children's. */
const usesOf = (tests: readonly Ontology.TestFact[]): string[] => [
  ...new Set(tests.flatMap((test) => [...(test.uses ?? []), ...usesOf(test.children ?? [])])),
];

/** One relation per declaration, `api` when any of its uses is; sorted by name, then path. */
export const relationsOf = (
  rows: readonly Store.Binding[],
  self: string,
): { readonly relations: Protocol.Relation[]; readonly truncated: boolean } => {
  const byIri = new Map<string, { row: Store.Binding; api: boolean }>();
  for (const row of rows) {
    if (row.other === self) {
      continue;
    }
    const known = byIri.get(row.other);
    const api = row.edge === Ontology.apiDependsOn.value;
    byIri.set(row.other, { row: known?.row ?? row, api: (known?.api ?? false) || api });
  }
  const relations = [...byIri.entries()]
    .map(
      ([iri, { row, api }]) =>
        new Protocol.Relation({
          node: new Protocol.TreeNode({
            id: `${SYMBOL}${iri}`,
            label: row.canonical ?? row.name,
            kind: 'symbol',
            branch: false,
            detail: semanticKind({ kind: row.kind, typeTerm: row.typeTerm, snippet: row.snippet, path: row.path }),
            ...(row.exported === 'true' ? {} : { exported: false }),
          }),
          via: api ? 'api' : 'impl',
          path: row.path,
        }),
    )
    // Exported declarations first: a private one is a detail of its module, and the cap drops those before any other.
    .toSorted(
      (left, right) =>
        Number(left.node.exported === false) - Number(right.node.exported === false) ||
        left.node.label.localeCompare(right.node.label) ||
        left.path.localeCompare(right.path),
    );
  return { relations: relations.slice(0, MAX_RELATIONS), truncated: relations.length > MAX_RELATIONS };
};

/** The most a card shows; a longer declaration or file is cut and marked truncated. */
const MAX_LINES = 120;

/**
 * Where a declaration starting at `start` (0-based) ends: the first line at which every bracket it
 * opened is closed again and the statement has ended. A scan rather than a parse, so a bracket in a
 * string or a comment can end it early or late; `MAX_LINES` bounds the damage.
 */
const declarationEnd = (lines: readonly string[], start: number): number => {
  let depth = 0;
  for (let index = start; index < lines.length && index < start + MAX_LINES; index++) {
    const text = lines[index].replace(/\/\/.*$/, '');
    for (const char of text) {
      if (char === '{' || char === '(' || char === '[') {
        depth++;
      } else if (char === '}' || char === ')' || char === ']') {
        depth--;
      }
    }
    const trimmed = text.trimEnd();
    // A line ending in an operator continues the statement on the next one.
    if (depth <= 0 && !/(=>|[=(,<|&?:])$/.test(trimmed)) {
      return index;
    }
  }
  return Math.min(lines.length, start + MAX_LINES) - 1;
};

/** Lines with their common leading whitespace removed: a member excerpt reads from the left edge, not a class's indent. */
export const dedent = (lines: readonly string[]): string[] => {
  const margin = Math.min(
    ...lines.filter((line) => line.trim().length > 0).map((line) => /^\s*/.exec(line)?.[0].length ?? 0),
  );
  return Number.isFinite(margin) ? lines.map((line) => line.slice(margin)) : [...lines];
};

/** The JSDoc or line comments directly above `start`, so a card carries the declaration's documentation. */
export const commentStart = (lines: readonly string[], start: number): number => {
  let index = start;
  while (index > 0 && /^\s*(\/\*\*|\*|\*\/|\/\/)/.test(lines[index - 1])) {
    index--;
  }
  return index;
};

/** The declarations a `deus:declarations` literal lists; none for a name declared once, or one that does not decode. */
export const parseDeclarations = (literal: string | undefined): Ontology.DeclarationFact[] => {
  if (!literal) {
    return [];
  }
  try {
    return Schema.decodeUnknownSync(Schema.Array(Ontology.DeclarationFact))(JSON.parse(literal)).slice();
  } catch {
    return [];
  }
};

/**
 * A name declared more than once (`interface X` and `const X`) reads as one card: each declaration with
 * the comment above it, in source order, a blank line between, in both forms.
 */
const mergedSource = (lines: readonly string[], facts: readonly Ontology.DeclarationFact[]) => {
  const parts = facts.map((fact) => {
    const declared = Math.max(0, fact.line - 1);
    const first = commentStart(lines, declared);
    const last = Math.min(fact.endLine - 1, declared + MAX_LINES - 1);
    const comment = lines.slice(first, declared);
    return {
      first,
      code: dedent(lines.slice(first, last + 1)).join('\n'),
      signature: fact.snippet === undefined ? undefined : dedent([...comment, ...fact.snippet.split('\n')]).join('\n'),
      truncated: fact.endLine - 1 > last,
    };
  });
  const first = Math.min(...parts.map((part) => part.first));
  const last = Math.max(...facts.map((fact) => fact.endLine - 1));
  // Declarations with only blank lines between them are one stretch of the file, shown as it is, line numbers true.
  const adjacent = facts.every((fact, index) =>
    index === 0
      ? true
      : lines.slice(facts[index - 1].endLine, parts[index].first).every((line) => line.trim().length === 0),
  );
  return {
    first,
    code:
      adjacent && last - first < MAX_LINES
        ? dedent(lines.slice(first, last + 1)).join('\n')
        : parts.map((part) => part.code).join('\n\n'),
    signature: parts.every((part) => part.signature === undefined)
      ? undefined
      : parts.map((part) => part.signature ?? part.code).join('\n\n'),
    truncated: parts.some((part) => part.truncated),
  };
};

/** Resolves node ids to their children, querying the store once per id kind for the whole batch. */
export const make = (store: Store.Api, root: string) =>
  Effect.gen(function* () {
    // Only a name the remote gave is kept: a failed lookup falls back for that request and is tried again.
    let named: string | undefined;
    const repository = Effect.gen(function* () {
      if (named === undefined) {
        named = yield* Git.githubName(root);
      }
      return named ?? basename(root);
    });

    /** Directories and packages directly under `dir` (`''` for the repository root). */
    const listing = (
      packages: readonly Package[],
      dir: string,
      docs: readonly Store.Binding[] = [],
      skip: ReadonlySet<string> = new Set(),
    ): Protocol.TreeNode[] => {
      const prefix = dir === '' ? '' : `${dir}/`;
      const byPath = new Map(packages.map((pkg) => [pkg.path, pkg]));
      const names = new Set<string>();
      for (const pkg of packages) {
        if (pkg.path.startsWith(prefix) && pkg.path !== dir) {
          names.add(pkg.path.slice(prefix.length).split('/')[0]);
        }
      }
      const toPackages = new Set(names);
      // Docs outside any package's code (a `docs/` folder, a README at the root) reach the tree through their directory.
      const inDir = docsIn(docs, dir, skip);
      for (const name of inDir.subdirs) {
        names.add(name);
      }
      return [
        ...[...names]
          .map((name) => {
            const path = `${prefix}${name}`;
            const pkg = byPath.get(path);
            return pkg
              ? new Protocol.TreeNode({
                  id: `${PACKAGE}${pkg.iri}`,
                  label: pkg.name,
                  kind: 'package',
                  branch: true,
                  detail: name,
                })
              : new Protocol.TreeNode({
                  id: `${DIR}${path}`,
                  label: name,
                  kind: 'dir',
                  branch: true,
                  ...(toPackages.has(name) ? {} : { docsOnly: true }),
                });
          })
          .toSorted(byLabel),
        ...inDir.files,
      ];
    };

    const docList = store.select(DOCS_QUERY);

    const packageList = store
      .select(PACKAGES)
      .pipe(Effect.map((rows) => rows.map((row) => ({ iri: row.pkg, name: row.name, path: row.path }))));

    /**
     * Each package's entrypoints, labelled with the subpath importers write; then its `src` as a
     * plain file tree, so modules no entry reaches (a service behind an app's bootstrap) have a
     * place too; then any packages nested in it.
     */
    const packageChildren = (
      packages: readonly Package[],
      requested: readonly Package[],
      docs: readonly Store.Binding[],
    ) =>
      Effect.gen(function* () {
        const rows = requested.length > 0 ? yield* store.select(entriesQuery(requested.map((pkg) => pkg.iri))) : [];
        const suites = requested.length > 0 ? yield* store.select(suitesQuery(requested.map((pkg) => pkg.iri))) : [];
        const result = new Map<string, Protocol.TreeNode[]>();
        yield* Effect.forEach(
          requested,
          (pkg) =>
            Effect.gen(function* () {
              const keys = yield* subpathKeys(root, pkg);
              // A package node can sit in more than one graph, so the same entry edge may come back twice.
              const files = new Map(
                rows.filter((row) => row.pkg === pkg.iri && !isManifest(row.path)).map((row) => [row.file, row]),
              );
              const sources = (yield* store.ask(hasSourcesQuery(pkg)))
                ? [
                    new Protocol.TreeNode({
                      id: `${FOLDER}${pkg.path}/src`,
                      label: 'src',
                      kind: 'folder',
                      branch: true,
                    }),
                  ]
                : [];
              const entries = [...files.values()]
                .map(
                  (row) =>
                    new Protocol.TreeNode({
                      id: `${MODULE}${row.file}`,
                      label: entryLabel(pkg, row.path),
                      kind: 'entry',
                      branch: true,
                      // The root entry is marked; the others' subpath key is their label's own stem.
                      detail: keys.get(row.path) === '.' ? ROOT_ENTRY : undefined,
                    }),
                )
                .toSorted(bySubpath);
              // Stories and tests are kept out of `src`, which is the package's code; each gets a group of its own.
              const own = suites.filter((row) => row.pkg === pkg.iri);
              const groups = [
                ...(own.some((row) => row.stories !== undefined)
                  ? [
                      new Protocol.TreeNode({
                        id: `${STORIES}${pkg.iri}`,
                        label: 'Stories',
                        kind: 'folder',
                        branch: true,
                        detail: 'stories',
                      }),
                    ]
                  : []),
                ...(own.some((row) => row.tests !== undefined)
                  ? [
                      new Protocol.TreeNode({
                        id: `${TESTS}${pkg.iri}`,
                        label: 'Tests',
                        kind: 'folder',
                        branch: true,
                        detail: 'tests',
                      }),
                    ]
                  : []),
              ];
              result.set(`${PACKAGE}${pkg.iri}`, [
                ...entries,
                ...sources,
                ...groups,
                ...listing(packages, pkg.path, docs, new Set(['src'])),
              ]);
            }),
          { concurrency: 8, discard: true },
        );
        return result;
      });

    /**
     * Each module's declarations, exports first, with every bare `export *` spliced in transitively;
     * `own: false` lists its exports alone, as a namespace publishes them. The closure is
     * walked one query per level over the whole frontier, so a deep barrel costs its depth, not
     * its width.
     */
    const moduleChildren = (modules: readonly string[], own = true) =>
      Effect.gen(function* () {
        const stars = new Map<string, string[]>();
        let frontier = [...new Set(modules)];
        while (frontier.length > 0) {
          for (const module of frontier) {
            stars.set(module, []);
          }
          const rows = yield* store.select(starsQuery(frontier));
          for (const row of rows) {
            stars.get(row.module)?.push(row.target);
          }
          frontier = [...new Set(rows.map((row) => row.target))].filter((target) => !stars.has(target));
        }

        const exportRows = yield* store.select(declarationsQuery([...stars.keys()]));
        const declared = new Map<string, Map<string, Protocol.TreeNode>>();
        const defaults = new Set<string>();
        for (const row of exportRows) {
          let nodes = declared.get(row.module);
          if (!nodes) {
            nodes = new Map();
            declared.set(row.module, nodes);
          }
          const namespace = row.target !== undefined;
          const exported = row.exported === 'true';
          // A private `X.y` is a namespace's or class's member, read under its owner rather than beside it.
          if (!exported && row.name.includes('.')) {
            continue;
          }
          if (isDefaultExport(row)) {
            defaults.add(row.symbol);
          }
          nodes.set(
            row.symbol,
            new Protocol.TreeNode({
              id: `${SYMBOL}${row.symbol}`,
              label: row.name,
              kind: namespace ? 'namespace' : 'symbol',
              // A class, interface or object type opens onto its members, as a namespace onto its module.
              branch: namespace || parseMembers(row.members ?? row.realMembers).length > 0,
              detail: namespace ? 'namespace' : rowKind(row),
              exported: exported ? undefined : false,
            }),
          );
        }

        // `export *` never re-exports a target's `default`, so only the module asked about keeps its own; nor
        // does it, or a namespace, reach what a module keeps to itself.
        const collect = (module: string, seen: Set<string>, into: Map<string, Protocol.TreeNode>, viaStar: boolean) => {
          seen.add(module);
          for (const [iri, node] of declared.get(module) ?? []) {
            const hidden = (viaStar || !own) && node.exported === false;
            if (!into.has(iri) && !hidden && !(viaStar && defaults.has(iri))) {
              into.set(iri, node);
            }
          }
          for (const target of stars.get(module) ?? []) {
            if (!seen.has(target)) {
              collect(target, seen, into, true);
            }
          }
        };
        return new Map(
          modules.map((module) => {
            const into = new Map<string, Protocol.TreeNode>();
            collect(module, new Set(), into, false);
            return [`${MODULE}${module}`, [...into.values()].toSorted(byExported)];
          }),
        );
      });

    /** A `src` folder's subfolders, then its modules, each a branch onto its exports. */
    const folderChildren = (folders: readonly string[], docs: readonly Store.Binding[]) =>
      Effect.forEach(
        folders,
        (folder) =>
          Effect.gen(function* () {
            const rows = yield* store.select(sourceFilesQuery(folder));
            const inFolder = docsIn(docs, folder);
            const subfolders = new Set<string>(inFolder.subdirs);
            const modules = new Map<string, Protocol.TreeNode>();
            for (const row of rows) {
              const rest = row.path.slice(folder.length + 1);
              const slash = rest.indexOf('/');
              if (slash >= 0) {
                subfolders.add(rest.slice(0, slash));
              } else {
                // A row is keyed by its id, and an entry's id is its file's: in `src` it is the same row as under
                // its package, a module, where every other file reads as the file it is.
                modules.set(
                  row.file,
                  row.entryOf === undefined
                    ? new Protocol.TreeNode({ id: `${MODULE}${row.file}`, label: rest, kind: 'file', branch: true })
                    : new Protocol.TreeNode({
                        id: `${MODULE}${row.file}`,
                        label: entryLabel({ iri: '', name: '', path: row.entryOf }, row.path),
                        kind: 'entry',
                        branch: true,
                        detail:
                          (yield* subpathKeys(root, { iri: '', name: '', path: row.entryOf })).get(row.path) === '.'
                            ? ROOT_ENTRY
                            : undefined,
                      }),
                );
              }
            }
            const nodes = [
              ...[...subfolders].map(
                (name) =>
                  new Protocol.TreeNode({
                    id: `${FOLDER}${folder}/${name}`,
                    label: name,
                    kind: 'folder',
                    branch: true,
                  }),
              ),
              ...modules.values(),
              ...inFolder.files,
            ].toSorted(
              // Folders before files, as a file explorer lists them; both are branches, so `byLabel` alone cannot tell.
              (left, right) => Number(right.kind === 'folder') - Number(left.kind === 'folder') || byLabel(left, right),
            );
            return [`${FOLDER}${folder}`, nodes] as const;
          }),
        { concurrency: 8 },
      ).pipe(Effect.map((entries) => new Map(entries)));

    /** A namespace export's children are its module's exports, without a row for the module between. */
    // A symbol that declares members lists them; a namespace's children are its module's (below).
    const symbolChildren = (symbols: readonly string[]) =>
      Effect.gen(function* () {
        const [namespaces, members] = yield* Effect.all(
          [namespaceChildren(symbols), symbols.length > 0 ? store.select(membersQuery(symbols)) : Effect.succeed([])],
          { concurrency: 'unbounded' },
        );
        for (const row of members) {
          // A symbol comes back once per graph it is in; the first row lists its members.
          if (!namespaces.has(`${SYMBOL}${row.symbol}`)) {
            namespaces.set(`${SYMBOL}${row.symbol}`, memberNodes(row.owner, row.members));
          }
        }
        return namespaces;
      });

    const namespaceChildren = (symbols: readonly string[]) =>
      Effect.gen(function* () {
        const rows = symbols.length > 0 ? yield* store.select(namespacesQuery(symbols)) : [];
        const modules = yield* moduleChildren(
          rows.map((row) => row.target),
          false,
        );
        return new Map(rows.map((row) => [`${SYMBOL}${row.symbol}`, modules.get(`${MODULE}${row.target}`) ?? []]));
      });

    /** A spec's blocks, and a block's nested ones, from one query over every spec they are in. */
    const blockChildren = (ids: readonly string[]) =>
      Effect.gen(function* () {
        const specs = ids.filter((id) => id.startsWith(SPEC_FILE) || id.startsWith(SPEC_BLOCK));
        const blocks = specs.filter((id) => id.startsWith(SPEC_BLOCK)).map((id) => id.slice(SPEC_BLOCK.length));
        const owners =
          blocks.filter(isIndexIri).length > 0 ? yield* store.select(blockFilesQuery(blocks.filter(isIndexIri))) : [];
        const files = [
          ...new Set([
            ...specs.filter((id) => id.startsWith(SPEC_FILE)).map((id) => id.slice(SPEC_FILE.length)),
            ...owners.map((row) => row.file),
          ]),
        ].filter(isIndexIri);
        const rows = files.length > 0 ? yield* store.select(blocksQuery(files)) : [];
        return specChildren(rows, specs);
      });

    /**
     * The children of each id.
     */
    const children = (ids: readonly string[]): Effect.Effect<Protocol.TreeChildren[], Store.StoreError> =>
      Effect.gen(function* () {
        const unique = [...new Set(ids)];
        const tail = (prefix: string) =>
          unique.filter((id) => id.startsWith(prefix)).map((id) => id.slice(prefix.length));
        const name = yield* repository;
        const found = new Map<string, Protocol.TreeNode[]>();

        if (unique.includes(Protocol.TREE_ROOT)) {
          // The root says which branch the tree shows.
          const branch = yield* Git.currentBranch(root);
          found.set(Protocol.TREE_ROOT, [
            new Protocol.TreeNode({
              id: `${REPO}${name}`,
              label: name,
              kind: 'repo',
              branch: true,
              detail: branch,
            }),
          ]);
        }

        const dirs = [
          ...tail(REPO)
            .filter((repo) => repo === name)
            .map(() => ''),
          ...tail(DIR),
        ];
        const packageIris = tail(PACKAGE).filter(isIndexIri);
        const packages = dirs.length > 0 || packageIris.length > 0 ? yield* packageList : [];
        const wantsDocs = dirs.length > 0 || packageIris.length > 0 || unique.some((id) => id.startsWith(FOLDER));
        const docs = wantsDocs ? yield* docList : [];
        // A package below the directory lists its own docs, so the directory leaves them to it.
        for (const dir of dirs) {
          const below = packages.filter((pkg) => dir === '' || pkg.path.startsWith(`${dir}/`));
          const outside = docs.filter((row) => !below.some((pkg) => row.path.startsWith(`${pkg.path}/`)));
          found.set(dir === '' ? `${REPO}${name}` : `${DIR}${dir}`, listing(packages, dir, outside));
        }

        const requested = packages.filter((pkg) => packageIris.includes(pkg.iri));
        // Any repository-relative path the tree could have minted (`[id]`, `(group)` included); `literal` escapes it
        // for the query, so only traversal and control characters are refused.
        const folders = tail(FOLDER).filter(
          (path) =>
            path.length > 0 && !path.split('/').includes('..') && ![...path].some((char) => char.charCodeAt(0) < 0x20),
        );
        const [byPackage, byFolder, byModule, byNamespace, bySuite, byBlock] = yield* Effect.all(
          [
            packageChildren(packages, requested, docs),
            folderChildren(folders, docs),
            moduleChildren(tail(MODULE).filter(isIndexIri)),
            symbolChildren(tail(SYMBOL).filter(isIndexIri)),
            suiteChildren(unique),
            blockChildren(unique),
          ],
          { concurrency: 'unbounded' },
        );
        for (const map of [byPackage, byFolder, byModule, byNamespace, bySuite, byBlock]) {
          for (const [id, nodes] of map) {
            found.set(id, nodes);
          }
        }

        // An id that names nothing (a stale one after a reindex) answers with no children rather than failing the batch.
        // Rows are keyed by id in the tree, so a child listed twice must not reach it twice.
        return unique.map(
          (id) =>
            new Protocol.TreeChildren({
              id,
              children: [...new Map((found.get(id) ?? []).map((node) => [node.id, node])).values()],
            }),
        );
      });

    /**
     * A package's story modules or test files, each by its path in the package; a module's stories, each
     * the declaration that exports it; a test file's groups and tests, and each group's, as the runner nests them.
     */
    const suiteChildren = (ids: readonly string[]) =>
      Effect.gen(function* () {
        const result = new Map<string, Protocol.TreeNode[]>();
        const groupIds = ids.filter((id) => id.startsWith(STORIES) || id.startsWith(TESTS));
        const fileOf = (id: string) =>
          id.startsWith(TEST_CASE) ? id.slice(TEST_CASE.length).split('|')[0] : id.slice(id.indexOf(':') + 1);
        const fileIds = ids.filter(
          (id) => id.startsWith(STORY_FILE) || id.startsWith(TEST_FILE) || id.startsWith(TEST_CASE),
        );
        const files = [...new Set(fileIds.map(fileOf))].filter(isIndexIri);

        if (groupIds.length > 0) {
          const packages = yield* packageList;
          const iris = [...new Set(groupIds.map((id) => id.slice(id.indexOf(':') + 1)))].filter(isIndexIri);
          const rows = iris.length > 0 ? yield* store.select(suitesQuery(iris)) : [];
          for (const id of groupIds) {
            const stories = id.startsWith(STORIES);
            const iri = id.slice((stories ? STORIES : TESTS).length);
            const pkgPath = packages.find((pkg) => pkg.iri === iri)?.path ?? '';
            result.set(
              id,
              rows
                .filter((row) => row.pkg === iri && (stories ? row.stories : row.tests) !== undefined)
                .map(
                  (row) =>
                    new Protocol.TreeNode({
                      id: `${stories ? STORY_FILE : TEST_FILE}${row.file}`,
                      label: row.path.startsWith(`${pkgPath}/`) ? row.path.slice(pkgPath.length + 1) : row.path,
                      kind: 'file',
                      branch: true,
                      detail: stories ? row.title : undefined,
                    }),
                )
                .toSorted(byLabel),
            );
          }
        }

        if (files.length > 0) {
          const rows = new Map((yield* store.select(fileSuiteQuery(files))).map((row) => [row.file, row]));
          for (const id of fileIds) {
            const file = fileOf(id);
            const row = rows.get(file);
            if (!row) {
              continue;
            }
            if (id.startsWith(STORY_FILE)) {
              result.set(
                id,
                parseFacts(Ontology.StoryFact, row.stories).map(
                  (story) =>
                    new Protocol.TreeNode({
                      id: `${SYMBOL}${Ontology.symbolIri(row.path, story.name).value}`,
                      label: story.name,
                      kind: 'symbol',
                      branch: false,
                      detail: 'story',
                    }),
                ),
              );
            } else if (id.startsWith(TEST_FILE)) {
              result.set(id, testNodes(file, '', parseFacts(Ontology.TestFact, row.tests)));
            } else {
              const place = id.slice(TEST_CASE.length).split('|')[1] ?? '';
              const test = testAt(parseFacts(Ontology.TestFact, row.tests), place);
              result.set(id, testNodes(file, `${place}.`, test?.children ?? []));
            }
          }
        }
        return result;
      });

    const readLines = (path: string) =>
      Effect.promise(() => readFile(join(root, path), 'utf8').catch(() => undefined)).pipe(
        Effect.map((text) => text?.split('\n')),
      );

    /** The code behind one node; `undefined` for a directory or repository, which have none of their own. */
    const source = (id: string): Effect.Effect<Protocol.TreeSource | undefined, Store.StoreError> =>
      Effect.gen(function* () {
        const isMember = id.startsWith(MEMBER);
        if (isMember || id.startsWith(SYMBOL)) {
          const [iri, key] = isMember ? id.slice(MEMBER.length).split('|') : [id.slice(SYMBOL.length), undefined];
          if (!iri || !isIndexIri(iri)) {
            return undefined;
          }
          const [row] = yield* store.select(symbolQuery(iri));
          if (!row) {
            return undefined;
          }
          const member =
            key === undefined ? undefined : parseMembers(row.members).find((fact) => memberKey(fact) === key);
          if (isMember && !member) {
            return undefined;
          }
          const lines = (yield* readLines(row.path)) ?? [];
          const facts = member ? [] : parseDeclarations(row.declarations);
          if (facts.length > 1) {
            const merged = mergedSource(lines, facts);
            return new Protocol.TreeSource({
              id,
              title: row.canonical ?? row.name,
              subtitle: facts.map((fact) => fact.kind).join(' + '),
              packageName: row.packageName,
              path: row.path,
              line: merged.first + 1,
              code: merged.code,
              signature: merged.signature,
              truncated: merged.truncated,
            });
          }
          const declared = Math.max(0, (member?.line ?? Number(row.line ?? 1)) - 1);
          const first = commentStart(lines, declared);
          // The recorded end line is exact; a store indexed before it was recorded falls back to the bracket scan.
          const recordedEnd = member?.endLine ?? (row.endLine === undefined ? undefined : Number(row.endLine));
          const end = recordedEnd === undefined ? declarationEnd(lines, declared) : recordedEnd - 1;
          const last = Math.min(end, declared + MAX_LINES - 1);
          const comment = lines.slice(first, declared);
          // A member's one-line signature takes its own line's indentation, so it sits under its JSDoc as in the file.
          const indent = member ? (/^\s*/.exec(lines[declared] ?? '')?.[0] ?? '') : '';
          const signature = member ? `${indent}${member.signature}` : row.snippet;
          const owner = row.canonical ?? row.name;
          return new Protocol.TreeSource({
            id,
            title: member ? `${owner}.${member.name}` : owner,
            subtitle:
              member?.kind ??
              semanticKind({ kind: row.kind, typeTerm: row.typeTerm, snippet: row.snippet, path: row.path }),
            packageName: row.packageName,
            path: row.path,
            line: first + 1,
            code: dedent(lines.slice(first, last + 1)).join('\n'),
            signature: signature === undefined ? undefined : dedent([...comment, ...signature.split('\n')]).join('\n'),
            truncated: end > last,
          });
        }

        if (id.startsWith(TEST_CASE)) {
          const [file, place] = id.slice(TEST_CASE.length).split('|');
          if (!file || !isIndexIri(file) || place === undefined) {
            return undefined;
          }
          const [row] = yield* store.select(fileSuiteQuery([file]));
          const test = row && testAt(parseFacts(Ontology.TestFact, row.tests), place);
          if (!row || !test) {
            return undefined;
          }
          const lines = (yield* readLines(row.path)) ?? [];
          const first = test.line - 1;
          const last = Math.min(test.endLine - 1, first + MAX_LINES - 1);
          const [owner] = yield* store.select(pathQuery(file));
          return new Protocol.TreeSource({
            id,
            title: test.name,
            subtitle: test.kind,
            packageName: owner?.packageName,
            path: row.path,
            line: test.line,
            code: dedent(lines.slice(first, last + 1)).join('\n'),
            truncated: test.endLine - 1 > last,
          });
        }

        const external = parseExternalId(id);
        if (external) {
          const found = yield* Library.find(external.specifier, external.chain, dirname(join(root, external.from)));
          if (!found) {
            return undefined;
          }
          const lines = found.code.split('\n');
          const lineOf = (offset: number) => found.code.slice(0, offset).split('\n').length - 1;
          const parts = found.spans.map((span) => {
            const declared = lineOf(span.start);
            const first = commentStart(lines, declared);
            const end = lineOf(span.end);
            const last = Math.min(end, first + MAX_LINES - 1);
            return { first, code: dedent(lines.slice(first, last + 1)).join('\n'), truncated: end > last };
          });
          const [head] = parts;
          return new Protocol.TreeSource({
            id,
            title: external.chain.length === 0 ? external.specifier : external.chain.join('.'),
            subtitle:
              found.spans.length === 0 ? 'module' : [...new Set(found.spans.map((span) => span.kind))].join(' + '),
            packageName: found.packageName,
            path: Library.displayPath(root, found.file),
            line: (head?.first ?? 0) + 1,
            code: head ? parts.map((part) => part.code).join('\n\n') : lines.slice(0, MAX_LINES).join('\n'),
            truncated: head ? parts.some((part) => part.truncated) : lines.length > MAX_LINES,
          });
        }

        if (id.startsWith(SPEC_BLOCK)) {
          const block = id.slice(SPEC_BLOCK.length);
          if (!isIndexIri(block)) {
            return undefined;
          }
          const [row] = yield* store.select(blockQuery(block));
          if (!row) {
            return undefined;
          }
          const lines = (yield* readLines(row.path)) ?? [];
          const first = Number(row.line) - 1;
          const end = blockEnd(lines, first);
          const last = Math.min(end, first + MAX_LINES - 1);
          return new Protocol.TreeSource({
            id,
            title: blockLabel(row),
            subtitle: 'block',
            packageName: row.packageName,
            path: row.path,
            line: first + 1,
            code: dedent(lines.slice(first, last + 1)).join('\n'),
            truncated: end > last,
          });
        }

        // A story module, a test file and a spec show as the file they are.
        const isModule =
          id.startsWith(MODULE) || id.startsWith(STORY_FILE) || id.startsWith(TEST_FILE) || id.startsWith(SPEC_FILE);
        if (isModule || id.startsWith(PACKAGE)) {
          const iri = id.slice(isModule ? id.indexOf(':') + 1 : PACKAGE.length);
          if (!isIndexIri(iri)) {
            return undefined;
          }
          let [row] = yield* store.select(pathQuery(iri));
          if (!row) {
            return undefined;
          }
          let path = isModule ? row.path : join(row.path, 'package.json');
          let lines = (yield* readLines(path)) ?? [];
          // A module that only forwards one other module (`export * from './impl.ts'`) shows the code it forwards.
          for (let file = iri, hop = 0; isModule && hop < MAX_FORWARDS && isBarrel(path, lines.join('\n')); hop++) {
            const targets = yield* store.select(reexportsQuery(file));
            const [target] = targets;
            if (targets.length !== 1 || !target || !isIndexIri(target.target)) {
              break;
            }
            const [next] = yield* store.select(pathQuery(target.target));
            const nextLines = next && (yield* readLines(next.path));
            if (!next || !nextLines) {
              break;
            }
            [file, row, path, lines] = [target.target, next, next.path, nextLines];
          }
          return new Protocol.TreeSource({
            id,
            title: isModule ? (row.path.split('/').at(-1) ?? row.path) : (row.name ?? row.path),
            subtitle: isModule ? fileKind(row.path) : 'package',
            packageName: isModule ? row.packageName : row.name,
            path,
            line: 1,
            code: lines.slice(0, MAX_LINES).join('\n'),
            truncated: lines.length > MAX_LINES,
          });
        }

        return undefined;
      });

    /** What a declaration uses and what uses it; a member's are its owner's, whose edges include its members'. */
    const relations = (id: string): Effect.Effect<Protocol.TreeRelations | undefined, Store.StoreError> =>
      Effect.gen(function* () {
        // A test, or a whole test file, uses what its lines name; nothing uses a test.
        if (id.startsWith(TEST_CASE) || id.startsWith(TEST_FILE)) {
          const [file, place] = id.slice(id.startsWith(TEST_CASE) ? TEST_CASE.length : TEST_FILE.length).split('|');
          if (!file || !isIndexIri(file)) {
            return undefined;
          }
          const [row] = yield* store.select(fileSuiteQuery([file]));
          const tests = parseFacts(Ontology.TestFact, row?.tests);
          const test = place === undefined ? undefined : testAt(tests, place);
          if (!row || (place !== undefined && !test)) {
            return undefined;
          }
          const refs = usesOf(test ? [test] : tests).filter(isIndexIri);
          const packageRefs = refs.filter((ref) => ref.startsWith(Ontology.MODULE_BASE));
          const [uses, unresolved] = yield* Effect.all([
            refs.length === 0 ? Effect.succeed([]) : store.select(testUsesQuery(refs)),
            packageRefs.length === 0 ? Effect.succeed([]) : store.select(unresolvedQuery(packageRefs)),
          ]);
          const dependencies = relationsOf(uses, file);
          const outside = externalsOf(
            unresolved.map((row) => ({ ...row, edge: Ontology.implDependsOn.value })),
            row.path,
          );
          const room = Math.max(0, MAX_RELATIONS - dependencies.relations.length);
          return new Protocol.TreeRelations({
            dependencies: [...dependencies.relations, ...outside.slice(0, room)],
            dependants: [],
            truncated: dependencies.truncated || outside.length > room,
          });
        }

        const symbol = id.startsWith(MEMBER)
          ? id.slice(MEMBER.length).split('|')[0]
          : id.startsWith(SYMBOL)
            ? id.slice(SYMBOL.length)
            : undefined;
        if (!symbol || !isIndexIri(symbol)) {
          return undefined;
        }
        const [uses, externals, users, testFiles, aliases] = yield* Effect.all([
          store.select(dependenciesQuery(symbol)),
          store.select(externalsQuery(symbol)),
          store.select(dependantsQuery(symbol)),
          store.select(testUsersQuery(symbol)),
          store.select(aliasesQuery(symbol)),
        ]);
        const dependencies = relationsOf(uses, symbol);
        const dependants = relationsOf(users, symbol);
        // The tests that use it, after the declarations: a test is a reader of the API, not a part of the code.
        const names = new Set([symbol, ...aliases.map((row) => row.ref)]);
        const tests = testFiles
          .toSorted((left, right) => left.path.localeCompare(right.path))
          .flatMap((row) => testUsers(row.file, row.path, parseFacts(Ontology.TestFact, row.tests), names));
        const room = Math.max(0, MAX_RELATIONS - dependants.relations.length);
        const outside = externalsOf(externals, pathOfSymbol(symbol) ?? '');
        const outsideRoom = Math.max(0, MAX_RELATIONS - dependencies.relations.length);
        return new Protocol.TreeRelations({
          dependencies: [...dependencies.relations, ...outside.slice(0, outsideRoom)],
          dependants: [...dependants.relations, ...tests.slice(0, room)],
          truncated:
            dependencies.truncated || dependants.truncated || tests.length > room || outside.length > outsideRoom,
        });
      });

    /** The ids from the top of the tree down to a package: repository, directories, enclosing packages. */
    const packagePath = (packages: readonly Package[], pkg: Package, name: string): string[] => {
      const byPath = new Map(packages.map((entry) => [entry.path, entry]));
      const parts = pkg.path.split('/');
      return [
        `${REPO}${name}`,
        ...parts.map((_, index) => {
          const prefix = parts.slice(0, index + 1).join('/');
          const enclosing = byPath.get(prefix);
          return enclosing ? `${PACKAGE}${enclosing.iri}` : `${DIR}${prefix}`;
        }),
      ];
    };

    /** Ids from below the root down to a module: its package, then either the entry it is or its place in `src`. */
    const modulePath = (packages: readonly Package[], file: string, name: string) =>
      Effect.gen(function* () {
        const [row] = yield* store.select(fileQuery(file));
        const pkg = packages.find((candidate) => candidate.iri === row?.pkg);
        if (!row || !pkg) {
          return undefined;
        }
        const above = packagePath(packages, pkg, name);
        if (yield* store.ask(entryQuery(pkg.iri, file))) {
          return [...above, `${MODULE}${file}`];
        }
        const src = `${pkg.path}/src`;
        if (!row.path.startsWith(`${src}/`) || /\.(test|stories|spec)\.tsx?$/.test(row.path)) {
          return above;
        }
        const parts = row.path
          .slice(src.length + 1)
          .split('/')
          .slice(0, -1);
        return [
          ...above,
          `${FOLDER}${src}`,
          ...parts.map((_, index) => `${FOLDER}${src}/${parts.slice(0, index + 1).join('/')}`),
          `${MODULE}${file}`,
        ];
      });

    /**
     * Where a node sits in the tree: the ids from below the root down to it, or down to its nearest
     * ancestor the tree shows (a declaration nothing exports is shown by its module). A symbol is
     * placed under the entry that exposes it when one does, and in its package's `src` otherwise.
     */
    const locate = (id: string): Effect.Effect<string[] | undefined, Store.StoreError> =>
      Effect.gen(function* () {
        // A member sits under its owner, when the owner is a row; otherwise the owner's place is as close as it gets.
        if (id.startsWith(MEMBER)) {
          const owner = `${SYMBOL}${id.slice(MEMBER.length).split('|')[0]}`;
          const path = yield* locate(owner);
          return path?.at(-1) === owner ? [...path, id] : path;
        }
        const name = yield* repository;
        const packages = yield* packageList;
        if (id.startsWith(PACKAGE)) {
          const pkg = packages.find((candidate) => `${PACKAGE}${candidate.iri}` === id);
          return pkg ? packagePath(packages, pkg, name) : undefined;
        }
        if (id.startsWith(MODULE)) {
          const file = id.slice(MODULE.length);
          return isIndexIri(file) ? yield* modulePath(packages, file, name) : undefined;
        }
        const symbol = id.slice(SYMBOL.length);
        if (!id.startsWith(SYMBOL) || !isIndexIri(symbol)) {
          return undefined;
        }
        const [declaration] = yield* store.select(declarationQuery(symbol));
        if (!declaration) {
          return undefined;
        }
        const exposures = (yield* store.select(exposureQuery(symbol))).toSorted(
          (left, right) => VIA_RANK[left.via] - VIA_RANK[right.via],
        );
        for (const exposure of exposures) {
          // `reexports+` also follows `export { x } from`, so a star exposure is kept only if the entry's
          // own rows (which splice bare `export *` alone) really list the symbol.
          if (exposure.via === 'star') {
            const listed = (yield* moduleChildren([exposure.entry])).get(`${MODULE}${exposure.entry}`) ?? [];
            if (!listed.some((node) => node.id === id)) {
              continue;
            }
          }
          const entryPath = yield* modulePath(packages, exposure.entry, name);
          if (entryPath) {
            return [...entryPath, ...(exposure.via === 'namespace' ? [`${SYMBOL}${exposure.namespace}`] : []), id];
          }
        }
        const inSource = yield* modulePath(packages, declaration.file, name);
        // Every declaration is a row under its module, those it keeps to itself included.
        return inSource && inSource.at(-1)?.startsWith(MODULE) ? [...inSource, id] : inSource;
      });

    return { children, source, locate, relations };
  });
